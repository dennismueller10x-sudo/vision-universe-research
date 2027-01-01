# Supertrader 9 – Abschlussübergabe an die zentrale Vision-Universe-Entwicklung

> **Einstieg Supertrader.** Aktuelle Arbeitsregeln: [CLAUDE.md](../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](README.md).


**Verbindlich ab 02.11.2026.** Bezugsstand: `main` @ `659df6c` (Merge #1190, 02.11.2026 ~08:10 UTC).

Dieses Dokument ist der Einstieg für den Supertrader. Es fasst den Abschlussstand der Supertrader-9-Sitzung (`session_01DVwZC6JN3UjKecEXEQg5Yz`, archiviert) zusammen und verweist auf die Einzelberichte. Bei einem Widerspruch zu älteren Supertrader-Dokumenten gilt dieses Dokument. Ausnahme: Zahlen, die laut ihrer Quelle zu einem späteren Stand gehören.

Grundregeln des Repositorys: [CLAUDE.md](../CLAUDE.md). Architektur und Datenfluss: [docs/VISION_UNIVERSE_ARCHITECTURE.md](VISION_UNIVERSE_ARCHITECTURE.md). Quant-Seite (Security Master, V13-Archiv, Backtests): [docs/quant/QUANT_FINAL_HANDOVER.md](quant/QUANT_FINAL_HANDOVER.md).

---

## 0. Startanleitung für den zentralen Claude-Code-Chat

**Zuerst lesen, in dieser Reihenfolge:**
1. [CLAUDE.md](../CLAUDE.md): Arbeitsregeln, Gates, Tests, Workflow-Regeln (ADR-005).
2. Dieses Dokument.
3. [SUPERTRADER_9_DAILY_OPERATIONS.md](SUPERTRADER_9_DAILY_OPERATIONS.md): Kandidaten-Tageslauf, Veröffentlichungsvertrag C1–C7, Inbetriebnahme.
4. [SUPERTRADER_9_OWNER_APPROVALS.md](archiv/SUPERTRADER_9_OWNER_APPROVALS.md): Owner-Entscheidungen und Verlauf, §15 (Aktivierungsweg) und §17–§19 (Abschluss).
5. [SUPERTRADER_9_CERTIFICATION_READINESS.md](SUPERTRADER_9_CERTIFICATION_READINESS.md): alle 13 Methoden (CC-1–CC-8, Blocker, Reihenfolge). **Nicht ändern:** Sein SHA-256 `89a6026937f1…cfde` ist im TOP5-Prüfplan gepinnt.
6. [SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md](SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md) und [SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md](SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md).
7. [docs/quant/QUANT_FINAL_HANDOVER.md](quant/QUANT_FINAL_HANDOVER.md), Abschnitte B2 (Security Master) und F (V13-Archiv).

**Abgeschlossen** (alles auf `main`):
- **Kandidaten-Tageslauf:** Workflow, Veröffentlichungsvertrag, Core-Dauerbetrieb, E2E-Prüfung und Alarme (#1137, #1146, #1191, #1198, #1218, #1220). Pages liefert nach dem Kandidatenlauf aus (#1199). Die E2E-Prüfung (SF9-E2E) rechnet seit 02.12.2026 am Stand der veröffentlichten Kandidaten (`--as-of`) und prüft DQ-SF8-8 gegen deren auf diesen Stand gekürzte Reihen, die nur in ihrem Temp-Verzeichnis liegen (`data-quality.mjs --sf8-reference-dir`, nie in einem Produktionsworkflow); so bleibt sie im Halbstand zwischen Kurs-Commit und Materialisierung prüfbar, die Regel DQ-SF8-8 ist unverändert.
- **Einmaliger Kandidaten-Refresh:** Commit `b7c4e9e`, Stand 30.10., DQ-SF8 PASS.
- **Historische Backtest-Infrastruktur:** Datenseite (#1189), Ausführungsseite (#1190).
- **Zertifizierungsvorbereitung TOP5:** C02, C01, C08, C12, C03 (#1196).
- **Gemeinsame CI-Blocker beseitigt:** #1219 (Quant-Wochenreihen-Tests), #1239 (Discover NL5). L1–L3 hat Technical behoben (#1188).
- **„Folgen“ (Fenster Methode) und „Melden“ (Fenster Ablauf), Owner 16.11.2026:** eingebaut, aber **aus bis zur Anwaltsprüfung** (MAR-Frage, [ANWALTSMAPPE.md](legal/ANWALTSMAPPE.md) N8); eingeschaltet wird in einem PR gemeinsam mit `ST_ALERTS_UI = true` (`supertrader/assets/st-redesign.js`), `VU_SUPERTRADER_ALERTS_ENABLED = "true"` (Worker) und der vorbereiteten Migration `supabase/prepared/supertrader_follows.sql`, siehe [FREIGABEN.md](accounts/FREIGABEN.md) „Supertrader Folgen/Melden“.

**Aufgaben der Quant-Sitzung** (laut [QUANT_FINAL_HANDOVER.md](quant/QUANT_FINAL_HANDOVER.md) §E und §H; Supertrader ändert dort nichts):
- **H1 Security Master 1.3.0 produktiv:** Freigabevorlage #1240, Owner-Datum. **Frist: Laufdatum 10.11.2026.** Ab dem 11.11. meldet die SF8-Eingangsprüfung den Stamm als STALE (`AUX_MAX_AGE_DAYS.master = 60`, `scripts/supertrader/source-faithful/product/input-gate.mjs`). Dann bricht jeder Kandidatenlauf mit Exit 3 ab.
- **H3 V13-Archivgeneration 2.0.0:** #1241. Danach die Leser umstellen, erst dann über die Löschung von 1.2.0 entscheiden.
- **#1119** (SEC-Statuskorrekturen): erst nach 1.3.0.

**Offene Supertrader-PRs** (alle Draft, keiner freigegeben, Basis `main`): #1233, #1234, #1235, siehe §8. Ältere Supertrader-Drafts, die durch gemergte PRs überholt sind, stehen in §8.2.

**Vor Merges und Aktivierungen prüfen:**
- Gate A: PRs mit Supertrader-Pfaden enthalten nur Supertrader-Pfade (`node scripts/supertrader/guard-protected-paths.mjs --base origin/main`).
- Die Schlüsselsuche der Supertrader Quality Gates (`grep api_key|secret|token|password|authorization` gefolgt von `:` oder `=`) muss sauber sein. Feldnamen wie `token` sind dort verboten.
- `SF8_AUTO_PUBLISH` nur nach Nachweis 1 aus §3.3, und erst nach gültigem Security Master 1.3.0.
- #1234 (V13-Studie) liest Archivgeneration 1.2.0. Vor einer Löschung von 1.2.0 muss der Workflow auf 2.0.0 umgestellt sein (§6).
- Sein Pin bindet #1196 an die Readiness-Matrix (`dependsOn` mit SHA-256). Diese Datei bleibt byte-gleich.

**Nächste drei technische Prioritäten:**
1. **V1 abschließen und `SF8_AUTO_PUBLISH` vorbereiten.** S1 mit den Nachtläufen vom 03.11. und 04.11., S5 mit dem SEC-Montagslauf vom 02.11. (geplant ~14:30 UTC). Danach S6 über Security Master 1.3.0 (Quant, bis 10.11.). Das sind nur Nachweise mit echten Lauf-IDs; die Variable setzt der Owner.
2. **#1235 nachziehen:** den Konflikt in `cert-prep-top5.mjs` mit `main` auflösen und das Planfeld `token` im ALL13-Plan wie in #1196 in `sourcePhrase` umbenennen (neuer Pin, Begründung im Commit). Danach unabhängiges Review und Owner-Freigabe. Anschließend der Regeltreue-Nachweis auf dem Referenz-Commit (TOP5 und ALL13).
3. **Echter historischer Lauf der V13-Delisting-Vergleichsstudie** über #1234. Voraussetzungen: Owner-Freigabe, die Secrets `VU_HISTORY_S3_*` und `V13_ARCHIVE_PRIVATE_KEY` vorhanden, Entscheidung zur Archivgeneration (1.2.0 oder nach #1241 2.0.0), sec-pit r12 im Snapshot-Speicher. Vorher #1233 (Turtle-Einheitsstopps) prüfen und integrieren, damit der Ausführungsaudit Turtle nicht mehr als `NOT_CHECKED_LEVEL_UNKNOWN` meldet.

### 0.1 Neustart 04.11.2026: V1 = Top 5 und entschiedene Lesarten

**Owner-Entscheidung 06.11.2026:** Kursmarken (Einstieg, Stopp, Schluss/Ausstieg, Entwicklung seit Einstieg) und die heutigen Bestände von Musterdepots und Hausstrategie sind wieder öffentlich, als Analyse nach benannter Methode („laut Methode“, keine Imperative); zurückgebaut sind #1451, #1452, #1473, #1479, #1480, #1481 und #1485, DQ-SF8-4 gilt wieder nur für Pläne außerhalb der Stufe MODELED, Backtest-Renditen bleiben nicht öffentlich.

V1 sind C01, C02, C03, C08 und C12; die übrigen acht Methoden stehen im Produkt als „in Forschung“. Backtests sind Forschung und laufen jetzt historisch („Forschung, nicht zertifiziert“), Zertifizierung ist ein späteres Etikett. Entscheidungsdatei: `scripts/supertrader/source-faithful/certification/READING-DECISIONS-2026-11-04.json` (Test `sf-reading-decisions.test.mjs`). Code, Parameter, Registrierungen und gepinnte Pläne bleiben unverändert; die Alternativen werden weiter als Varianten berichtet.

- **PS-C01-READINGS:** Referenz SKIP und 10-Tage-Failsafe-Ausstieg, wie der gepinnte Turtle-Code rechnet; TAKE und 20D bleiben Szenarien.
- **PS-C03-BOTTOM-START:** Referenz AFTER_TOP_DAY, DAR-Q7 gilt als „nicht in der neuen Box“; AFTER_TOP_CONFIRMED bleibt Variante.
- **PS-C08-SETUP-PROXY:** CONSOLIDATION_10 ist für die Forschung tragfähig (CC-3 bleibt offen), der historische Test misst die Referenz ohne Momentum-Auswahl.
- **PS-C12-READINGS:** 50-Sitzungen-Volumenfenster und Verletzungslesart LATER_DAYS (FAQ); NEXT_DAY bleibt Variante.
- **FP-ST-03:** Option A, PIT-SIC-Gruppen aus EDGAR als Forschungsstudie; die Referenz ohne Gruppen bleibt hashgleich.
- **FP-ST-05:** Owner-Entscheidung 05.11.2026: kein Buchkauf. Das Original war nur für CC-1 (Zertifizierung) nötig, und die ist keine Voraussetzung mehr. Die Minervini-Regeln bleiben auf Basis der Übersetzungen und der W-MIN18-Antworten. C06 wird zusätzlich als manuelle Methode geführt (Option C).
- **SF8-Datenbudget (05.11.2026):** Mit Security Master 1.3.0 (5.098 Titel) verdoppeln sich die Kandidaten (3.133 → 6.057, öffentlich 22,1 MB, C12 2,23 MB). Das Budget steigt deshalb auf 32 MB gesamt und 4 MB je Datei (Workflow und DQ-SF8-7, #1425); am Modell ändert sich nichts.
- **C08 FID-3 (05.11.2026):** Die Diagnose der 16 belegten Kullamägi-Trades (Läufe 42040595941, 42043947326) zeigt, dass vier erkannte und ausgelöste Trades mangels freien Kapitals abgelehnt wurden. FID-3 ist deshalb FID-1 plus Auswahl: je Tag höchstens 3 neue Kauf-Stopps, die mit dem höchsten Momentum-Perzentil (VU-Konvention, vor dem ersten Lauf festgelegt). Momentum-Schwelle, Preisgrenze und Setup bleiben unverändert.
- **C08 FID-4 (05.11.2026, Steuerung Weg a):** FID-3 mit Kullamägis Positionsgröße (1 % Risiko, Kappe 25 %, höchstens 5 Positionen) ist die letzte Fassung für C08. Regel und Erfolgskriterium stehen vorab in `certification/C08-FID4-PREREGISTRATION.json`: Netto-CAGR über SPY, Erwartung über 0 R und mindestens 100 Trades, jeweils zu Kosten REF. Erst auf DEV rechnen, nur bei Erfüllung einmalig auf dem Holdout; keine weiteren Varianten.
- **C08 abgeschlossen (05.11.2026):** FID-4 hat die vorregistrierte Regel auf DEV nicht erfüllt (Lauf 42060179992). Deshalb kein Holdout und keine weitere Variante; C08 gilt als „Erkennung je Trade, Portfolio nicht bestätigt“.
- **C06/C07 FID-1 (05.11.2026):** Die Referenzmessung (Lauf 42064067482) zeigt gesättigtes Kapital und Auswahl nach Hash-Reihenfolge; keiner der belegten Minervini-Trades wird getroffen. FID-1 ist je Methode die einzige vorab festgelegte Fassung (`certification/C06-C07-FID1-PREREGISTRATION.json`): RS-Proxy mindestens 70, je Tag höchstens 3 neue Kauf-Stopps nach RS, Ausstieg FREEROLL_2R. Das Kriterium ist dasselbe wie bei C08 FID-4; der Holdout folgt nur bei Erfüllung und nach Bestätigung durch die Steuerung.

- **Audit am letzten Handelstag:** Ein Kauf am letzten Handelstag vor einem Delisting (Order am Vortag scharf, Füllung zur Eröffnung, Abrechnung zum letzten Kurs) ist ausführbar und wird im Audit `st9-hist-execution-1.2.0` gezählt, nicht als Verstoß gewertet; nur ein Kauf danach bleibt ein Verstoß. Die Engines bleiben unverändert (ihr Code ist in SF6-PAPER-2027 gepinnt). Anlass: V13-Studie 41861419543 und Top-5-Lauf 41869479235 mit je 1–5 solchen Käufen je Methode.

- **Top-5-Backtest nach der Prüfung durch Strang E (`st-hist-top5-1.1.0`):** Der Lauf weist den Delisting-Erlös als Sensitivität aus. Ab `1.2.0` geschieht das in echten Neuläufen mit den Abrechnungsszenarien der Engines: S0 = 100 % (Referenz), S1 = 70 %, S2 = 0 % bei Insolvenz-Delisting, sonst 70 %. Die nachträgliche Kurvenbuchung aus `1.1.0` ergab bei fast leerem Konto Verluste über 100 % und ist ersetzt. DQ-K5 wird als Sensitivität mitgerechnet (dieselben Referenzen ohne Quarantäne). Gezählt werden die Endursachen der Population (DATA_GAP = zensiert) und die Austritte je Methode. Ein nicht bestandener Ausführungsaudit beendet den Lauf mit Exit 4 (fail closed). Grenze: Der Audit prüft Stopps und Füllungen teils mit den Leveln der Engine; Einstiegs- und Add-Trigger leitet er nicht unabhängig her. Die Ergebnisse sind daher „geprüft auf Buchhaltung und Ausführungsregeln“, nicht „unabhängig reproduziert“.
- **Screener-Kriterien (Plan §7 Z5):** `scripts/supertrader/source-faithful/product/screener-export.mjs#screenerColumns` formt den veröffentlichten Kandidatenstand (`supertrader/data/sf-candidates/index.json`) je Ticker in Spalten um: Methoden, V1 bzw. in Forschung, höchste Stufe je Ticker und je Methode, Datenstand, Etikett „Research, keine Empfehlung“. Es ist kein neues Artefakt und kein Fachmodell. Den Einbau in `products/screener/producer/build-universe.mjs` übernimmt der Screener-Erzeuger (Strang A).
- **FP-ST-01:** Owner-Entscheidung 05.11.2026: keine weiteren Datenanbieter und auch keine Anfragen. Kapitalmaßnahmen kommen nur aus Tiingo und Marketstack. Die 83 ungeklärten Fälle bleiben ausgeschlossen bzw. werden als Sensitivität ausgewiesen; CC-5 bleibt damit offen.
- **Tiingo-Splits (Strang H, 06.11.2026):** Der freigeschaltete Corporate-Actions-Endpunkt hat die vorregistrierte Abnahme E1 gegen die 83 Sitzungen nicht bestanden (Lauf 42169294842: alle 72 Ticker bekannt, aber nur 2 von 83 Sitzungen mit einem Split im Fenster, beide passen weder zur Eröffnung noch zum Schluss), deshalb wird Tiingo keine Prüfquelle für die DQ-K5-Quarantäne; die 83 bleiben ausgeschlossen, die Preiswahrheit bleibt `return-series.js#splitFactors` (ADR-002), Einzelheiten in [SUPERTRADER_7_TIINGO_SPLITS_PROBE.md](SUPERTRADER_7_TIINGO_SPLITS_PROBE.md).

- **Plausibilität Darvas (C03), `st-hist-top5-1.3.0`:** Der Einstieg liegt 1 Cent über dem Box-Hoch, der Stopp 1 Cent darunter. Erreicht ein Tagesbalken beides, bucht die Referenz (MA-DAR-INTRABAR-ORDER = PESSIMISTIC) den Stopp am selben Tag. Im Lauf 41984749745 traf das 87 % der Trades, mit etwa 390-fachem Jahresumschlag. Der Lauf rechnet deshalb die vorregistrierte Variante ALT-INTRABAR-OPTIMISTIC als Spannweite mit. C03 gilt bis zu Intraday-Daten als „auf Tagesbalken nicht bestimmbar“. Kein Buchungsfehler: Abgleich und Audit sind bestanden.

- **Historischer Backtest der übrigen 8 Methoden (Strang H, 06.11.2026, `st-hist-top5-1.11.0` Modus `rest8`, Lauf 42170095105):** Die Fenster sind DEV 2016–2026 und Snapshot `sts1-134d4d62…`. Gerechnet wird mit DQ-K5, vier Kostenstufen, SPY-Vergleich, ohne-DQ-K5-Sensitivität und Universum B (V13, 229 delistete Titel). Audit und Abgleich sind bei allen Methoden bestanden. Ergebnis nur versiegelt (Owner und Prüfschlüssel); keine der acht Methoden liegt zu irgendeiner Kostenstufe über SPY. Im Katalog trägt jede Methode `historicalTest` mit Status „getestet“ und dem Label „Forschung, nicht zertifiziert“, ohne Kennzahl. Lesarten (Strang H, je ein Satz):
  - **C04, C05, C11, C13:** unveränderte SF6-Referenz wie bei den Top 5; Auswahl bei knappem Kapital nach der Engine-Reihenfolge, keine nachträgliche Rangregel.
  - **C06, C07:** unveränderte SF6-Referenz; FID-1 ist bereits gesondert gemessen (Lauf 42064067482) und wird hier nicht wiederholt.
  - **C09 (Episodic Pivot):** Chart-EP-Modellstudie auf dem privaten IEX-Minuten-Cache (0 Anfragen) auf dem Tagessatz CLEAN. Daten erst ab 2017, deshalb ab 2017 gerechnet und nicht holdout-fähig.
  - **C10 (Parabolic Short):** Trade-Studie je Short für beide Überlappungsregeln (INDEPENDENT, ONE_POSITION_PER_TICKER) ohne Leihkosten. Ein SPY-Vergleich ist nicht sinnvoll, auch C10 ist nicht holdout-fähig.

- **Holdout 2008–2015 verbraucht (Strang H, 06.11.2026):** Der Lauf war einmalig und vorregistriert (Protokoll-SHA `48afb49c…`, Ledger SEALED). Die 11 rechenbaren Supertrader-Methoden und Quant Value Momentum N20 wurden mit Holm über 12 Hypothesen geprüft. Keiner der Kandidaten schlägt SPY. Ergebnisse versiegelt in `docs/research/holdout/results/`, Einschränkungen in `docs/research/holdout/ERGEBNIS-2008-2015.md`. Keine weiteren Läufe auf 2008–2015 und keine Variantensuche mehr; eine Bestätigung ist nur noch mit Vorwärtsdaten (PAPER_2027) möglich.

- **Ergebnisse der Diagnose und des TraderFox-Vergleichs (Owner-Auftrag 29.11.2026, intern, Forschung, nicht zertifiziert, keine Veröffentlichung ohne Owner-Freigabe):** DEV 2016-01-04 bis 2026-09-30, DQ-K5, SPY Total Return 15,1 % p. a. Läufe 46007837577 und 46007862290 (Wasserfall), 46132171710 und 46132189179 (Top-1000-Vergleich), alle `run-st-diagnose.mjs`, versiegelt.
  - *Wasserfall* (CAGR; D0 Referenz → D3 Messung repariert → T4 TraderFox-Rechnung mit bester Variante): Turtle S1 −31,2 → −7,1 → 7,8; Turtle S2 −13,3 → 3,7 → 9,9; Darvas −31,7 → 2,2 → 13,4; Kullamägi −39,3 → −19,4 → 9,5; Holy Grail −12,7 → 5,0 → 32,7; BGU −3,6 → −8,8 → 10,2; Weinstein Investor 9,1 → −0,6 (Auswahl nach Stärke schadet) → 36,3. Kostenanteil der Referenz: Darvas 42,9 %, Kullamägi 17,6 %, Holy Grail 5,6 % des Kapitals je Jahr.
  - *Top-1000-Vergleich* (dieselben Regeln, günstige Kosten, Tageskerze optimistisch, Turtle 0,25 %, keine Auswahl nach Stärke; alle Titel → heute 1.000 größte, CAGR / max. Verlust alle Titel): Minervini Power Play 10,2 → 28,3 (−76,9); Weinstein Investor 6,7 → 19,5 (−49,3); Weinstein Trader 3,2 → 16,2 (−46,1); Darvas −3,9 → 7,0 (−71,1); BGU −11,0 → 2,4 (−75,8); Holy Grail 0,2 → 7,0 (−50,3); Minervini SEPA 0,7 → 4,8 (−36,3); Turtle S2 3,7 → 6,4 (−64,7); Turtle S1 −7,1 → −4,3 (−79,2); Pocket Pivot 10,6 → 10,4 (−57,3); Kullamägi −31,8 → −16,8 (−98,4). C09/C10 nicht gerechnet (Minutendaten, Short).
  - *Lesart:* ehrlich schlägt keine Methode SPY; die Auswahl der heute größten Titel hebt im Mittel um etwa 9 Prozentpunkte je Jahr. Darvas ist schwach, weil das Modell nur den mechanischen Teil abbildet (Stopp einen Cent unter dem Box-Hoch, rund 50-facher Jahresumschlag auch mit günstigen Kosten) und die Auswahl nach Branche und Gewinnkraft, das Volumenurteil und die Marktlage manuell bleiben (`contracts/darvas.mjs`, DAR-MR-SELECTION, DAR-MR-VOLUME); das Allzeithoch ist nur ab 2015 prüfbar.
- **Techno-fundamentale Auswahl automatisiert, Vorher/Nachher (Owner-Auftrag 29.11.2026, intern, Forschung, nicht zertifiziert):** `run-st-diagnose.mjs` Art `techno`, Läufe 46246006168 und 46246029644, DEV 2016–2026, günstige Kosten, Tageskerze optimistisch, SPY 15,1 % p. a. Regeln je Quelle (VU-Lesart, Branche = PIT-SIC3, fail closed ohne Daten): Darvas Branchenführer (oberstes Fünftel nach 52 Wochen) + Gruppe über steigender 30-Wochen-Linie + EPS und Umsatz über Vorjahr; Weinstein nur Gruppe; Pocket Pivot und BGU Führer + Gewinn; Kullamägi nur Führer. CAGR vorher → nachher (max. Verlust), alle Titel: Weinstein Investor 6,7 → **14,4** (−49,3 → −40,5); Weinstein Trader 3,2 → **9,6** (−46,1 → −37,7); Darvas −3,9 → −3,4 (−71,1 → −39,1, Trades 7.546 → 2.439); BGU −11,0 → 0,0 (−75,8 → −45,1); Pocket Pivot 10,6 → 5,3 (−57,3 → −41,5); Kullamägi −31,8 → −28,7. *Lesart:* Weinsteins eigene Gruppenregel (WEIN-SF-GROUP) hebt beide Weinstein-Methoden um 6 bis 8 Prozentpunkte je Jahr; sie war vor dem Lauf aus der Quelle festgelegt und ist nicht aus den Daten gesucht. Bei Darvas halbiert die Auswahl den größten Verlust, die Rendite bleibt negativ, weil der Ein-Cent-Stopp bleibt. Für Pocket Pivot schadet die Lesart „Führer + Gewinn“; sie bleibt dort Evidenz. Etwa ein Fünftel der Prüfungen scheitert an fehlender SIC-Zuordnung (fail closed). Übernahme in den Tageslauf je Methode nur als eigener PR; Bestätigung über PAPER_2027.
- **Minervini SEPA mit Gewinnbedingung, Vorher/Nachher (06.12.2026, intern, Forschung, nicht zertifiziert; `run-st-diagnose.mjs` 1.5.0 Art `techno`, Läufe 47664000084 und 47665839046, DEV 2016–2026, günstige Kosten, Tageskerze optimistisch, SPY 15,1 % p. a.):**
  - Regel: MIN-SF-FUNDAMENTALS als Filter auf den Setup-Index, die Engine bleibt unverändert. EPS und Umsatz des letzten gemeldeten Quartals liegen über dem Vorjahresquartal; ohne Daten ist die Regel nicht erfüllt. Power Play bleibt ohne Regel, weil die Quelle keine sichtbaren Fundamentaldaten verlangt (MIN-SF-PP-NOFUND).
  - Drei Lesarten der Quartalsreihe:
    - RAW: erstgemeldete Werte, über einen Split hinweg verzerrt.
    - SPLIT: Vorjahres-EPS split-konsistent; ein abgeleitetes Q4 ist nicht bestimmbar.
    - SPLIT_Q4: wie SPLIT, ein abgeleitetes Q4 zählt aber, wenn in 760 Tagen kein Split liegt. Diese Lesart wurde nach dem ersten Lauf und vor dem zweiten festgelegt; sie kommt den Daten des Tageslaufs am nächsten.
  - CAGR (max. Verlust), alle Titel: vorher 0,7 (−36,3, 968 Trades); RAW −0,8 (−47,9); SPLIT 1,3 (−40,0); SPLIT_Q4 −1,3 (−51,3, 659 Trades).
  - Heute 1.000 größte Titel: vorher 4,8 (−31,2); SPLIT 7,2 (−19,6); SPLIT_Q4 6,5 (−26,7).
  - *Entscheidung:* Die Gewinnbedingung kommt nicht in den Tageslauf; sie bleibt Evidenz, wie bei Pocket Pivot.
    - Auf allen Titeln (mit Delistings) verschlechtert sie in der vollständigsten Lesart Rendite und größten Verlust.
    - Der kleine Gewinn unter SPLIT entsteht nur durch das Weglassen der Q4-Quartale.
    - Nur auf den heute größten Titeln hilft sie; das ist der Überlebenden-Effekt, der den TraderFox-Vergleich hebt.
    - Etwa 27 % der Prüfungen bleiben nicht bestimmbar (kein Split-Faktor).
- **Engine-Stufe der Verlust-Methoden (29.11.2026, intern, Forschung, nicht zertifiziert; Läufe 46254085668, 46254109792, 46257612312; Art `engine` bzw. `techno`):** Nur Quellregeln, die bisher manuell blieben, kumulativ ab der ehrlichen Basis (CAGR, max. Verlust; SPY 15,1 % p. a.). Darvas −3,9 → Auswahl −3,4 → Marktlage −3,4 → 5 × 20 % −5,7 (max. Verlust −71 → −39 → −39 → −56). Kullamägi −31,8 → Führer −28,7 → Marktfilter −19,9 → 1 % Risiko −22,2. BGU −11,0 → Führer + Gewinn 0,0 → Aufwärtstrend −0,2. Turtle mit TUR-LIMIT6/10 (Korrelationsgruppen RAW-126): S1 −7,1 → −7,1, **S2 3,7 → 10,7** (−65 → −59). Weinstein mit der Lesart des Tageslaufs (unbekannte Gruppe sperrt nicht): **Investor 6,7 → 18,4** (−49 → −38), Trader 3,2 → 1,6 (−46 → −53); mit „unbekannt sperrt“ waren es 14,4 und 9,6. *Lesart:* Darvas, Kullamägi und BGU werden durch ihre Quellregeln sicherer, aber nicht profitabel; der Verlust liegt in der Kernregel (Stopp am Ausbruchspunkt auf Tageskerzen), die unverändert bleibt. Turtles Korrelationsgrenze hilft S2 deutlich. Weinstein Investor ist unter beiden Lesarten der klare Gewinner; Trader hängt stark von der Lesart ab und gilt als nicht belastbar verbessert. Die Lesart des Tageslaufs stand vor diesem Lauf fest (Quellwortlaut). Bestätigung über PAPER_2027.
- **Kullamägi vollständig (29.11.2026, intern, Forschung, nicht zertifiziert; Lauf 46266026771, Art `kk`, günstige Kosten; CAGR, max. Verlust; SPY 15,1 % p. a.):** Der Backtest wandte die Auswahl der 1–2 % stärksten (KK-005) bisher nicht an; jetzt mit derselben Lesart wie live (O-6, bestes 1/3/6-Monats-Perzentil ≥ 98). *Breakout:* Referenz −31,8 (−98) → P98 −39,2 (34 % der Signale bestehen P98, ein Vorlauf von 30 % liegt fast immer in den oberen 2 %) → mit Marktfilter −23,5 → P98 mit Kauf im Schluss des Ausbruchstags (KK-012 wörtlich) −15,2 → alles zusammen **−5,0** (−73). Median-Haltedauer 2–4 Tage, Trefferquote 27–35 %: der Tagestief-Stopp fällt auf Tageskerzen meist sofort. *Episodic Pivot* (neu, `research/kk-ep-parabolic.mjs`, Gap ≥ 10 %, Volumen ≥ 3 × 50-Tage-Schnitt, Stopp Tagestief ≤ 1,5 ADR, Trailing SMA20): −6,4 (−85); vorab registrierte Varianten Volumen 2× −2,1, 5× 3,8; Trailing SMA10 −11,7, SMA50 6,9 (−48); Teilverkauf −1,1; Earnings-EP 3,5 (−19, 691 Trades); 3–6 Monate seitwärts 4,1 (−23); beides −1,2; mit Marktfilter 3,8. *Parabolic Long* (−50 % in ≤ 5 Tagen, erster grüner Tag): 0,1 bis 0,7. *Parabolic Short* (eigene Short-Abrechnung, Leihgebühr 10 % p. a.): −10,5 (−72); ab +100 % für alle 0,3; Ziel SMA20 −11,3; Leihgebühr 0 % −8,9, 50 % −16,9. *Lesart:* Keine Kullamägi-Methode schlägt auf Tagesbalken den Index; die beste Variante (EP mit SMA50) ist eine von neun und deshalb kein Ergebnis. Seine Einstiege (Opening-Range, erste rote 5-Min-Kerze) und die Prüfung der Nachricht beim EP sind ohne Minuten- und Nachrichtendaten nicht abbildbar. Im Produkt bleiben C08–C10 Scanner ohne Renditeaussage.
- **O'Neil, Kell, Luk und Reihenfolge-Probe (30.12.2026, intern, Forschung, nicht zertifiziert; Läufe 52822876281 `swing`, 52831127330 `order`, `research/swing-leaders.mjs`; CAGR in %, günstige Kosten, alle Titel mit Delistings, SPY 15,1 % p. a.):** Regeln von O'Neil, Kell und Luk stammen aus Sekundärquellen, der Leader-Rücksetzer aus Beiträgen eines Traders. Bei mehr Signalen als Kapital entscheidet eine neutrale Reihenfolge, welche Titel gekauft werden; dieselbe Regel lief deshalb mit 12 Reihenfolgen (Median, Spanne): Kell mit RS ≥ 90 10,6 (8,4 bis 14,9); O'Neil mit RS ≥ 80 8,0 (2,2 bis 13,0); Leader-Rücksetzer 5,1 (0,0 bis 10,1); Pocket Pivot 8,5 (−0,6 bis 11,9), mit Gruppe 8,2 (−4,0 bis 17,3); Weinstein Investor 4,2 (−0,7 bis 13,6), **mit Gruppe 7,2 (0,8 bis 18,4)**, mit Gruppe und Marktfilter 10,1 (3,3 bis 18,2). Luk ist auf Tageskerzen nicht prüfbar (Stopp unter 4 %). *Korrektur:* Die oben genannten 18,4 % für Weinstein Investor sind die beste der 12 Reihenfolgen, nicht der typische Wert. *Entscheidung:* keine neue Methode in den Tageslauf, keine Regeländerung; Einzelläufe mit knappem Kapital künftig nur mit Reihenfolge-Spanne nennen.
- **Ganz in Bar bei schwachem Nasdaq (31.12.2026, intern, Forschung, nicht zertifiziert; Läufe 52964904851 und 52974055404 `cash`, `run-st-diagnose.mjs` 1.8.0; 2016–09/2026, Median aus 8 Kaufreihenfolgen, SPY 15,1 % p. a.):** Regel „alles verkaufen, wenn QQQ unter EMA21 und EMA50 schließt“. Gegenprobe: dieselben Barphasen zeitlich verschoben. CAGR in % ohne Regel → Vollausstieg / nur Kaufstopp / Ausstieg unter SMA200 / Gegenprobe zum Vollausstieg: Leader-Mix (Stop 4 %) 3,1 → 4,9 / 5,9 / 5,2 / 1,0; Leader-Mix (Stop 7 %) 5,2 → 7,4 / 7,7 / 7,2 / 2,1; Kell 10,6 → 7,2 / 8,1 / 11,3 / 7,0; O'Neil 8,3 → 5,5 / 10,1 / 12,6 / 4,6; Weinstein mit Gruppe 7,2 → 3,4 / 9,3 / 5,3 / 1,8; Pocket Pivot 8,5 → 6,8 / 7,9 / 5,7 / −0,5. Der Vollausstieg schlägt die Gegenprobe in 6 von 6 Fällen (das Timing trägt Information), kostet aber bei allen vier Einzelmethoden Rendite; der Rückgang wird kleiner (O'Neil −47 → −35, Kell −35 → −30, Weinstein unverändert −44). Der SMA200-Ausstieg schlägt seine eigene Gegenprobe in 4 von 4 geprüften Fällen, ist gegenüber „ohne Regel“ aber nur bei O'Neil deutlich besser (7 von 8 Reihenfolgen). Kein Median erreicht SPY. Grenzen: kein langer Bärenmarkt im Fenster, Barzins nicht gerechnet, je eine Verschiebung als Gegenprobe, viele Varianten verglichen. **Entscheidung:** kein Vollausstieg in die Live-Methoden; O'Neil mit SMA200-Ausstieg und Weinstein mit Kaufstopp sind Kandidaten für den Vorwärtstest.
- **Methoden-Labor: alle Regelwerke mit allen Stellschrauben (01.01.2027, intern, Forschung, nicht zertifiziert; Läufe 53142132065, 53156289813, 53156558236 `lab`, 53165346209 und 53167998223 `labcheck`; `research/method-lab.mjs`, `short-lab.mjs`, `earnings-dates.mjs`):** 19 Regelwerke (alle 13 Methoden mit ihren Varianten, dazu O'Neil, Kell, Luk, Leader-Rücksetzer, Leader-Mix), 1.346 Einzelvarianten aus Marktfilter, Aufbau, Größe, Stopp, Ausstieg, Gewinnschutz, Quartalszahlen, Auswahl und Rang, je 8 Kaufreihenfolgen; danach schrittweise Kombination. *Auswahl nur auf 2016–2020 (H1), Prüfung 2021–09/2026 (H2).* Härtetest je Endkette: 24 Reihenfolgen, fünffache Kosten, ohne die zehn einträglichsten Titel (Rückschau, nur Klumpenmaß), 24 Zufallsketten. CAGR in %, Median, H1 / H2, max. Verlust gesamt; SPY mit Dividenden 15,5 / 14,7, −34: Kullamägi EP (Chandelier 5 ATR, schwankungsstärkste zuerst, Umsatz ≥ 20 Mio. $, 1 % Risiko) 53,0 / **17,9**, −60, ohne Top 10 H2 −16,9; Weinstein Trader 29,1 / 11,3, −35; Weinstein Investor 29,7 / 10,6, −36; Kell 25,2 / 9,2, −38; O'Neil 31,6 / 7,0, −44; Kullamägi Breakout 22,8 / 4,5, −38; Leader-Mix 12,3 / 4,4, −34; Turtle S2 11,3 / 3,0, −41; Minervini SEPA 32,9 / 2,8, −40; Leader-Rücksetzer 17,8 / 0,9, −41; Pocket Pivot 12,2 / −2,3, −59; Holy Grail 32,3 / −3,0, −70; Luk 17,1 / −3,4, −67; Turtle S1 7,7 / −4,7, −55; Power Play 58,6 / −9,2, −82; Darvas 33,3 / −9,5, −72; Parabolic Short (Leihgebühr angenommen) 17,6 / −15,9, −73; Buyable Gap-Up 22,5 / −22,8, −89; Parabolic Long 23,6 / −36,2, −96. *Befund:* Nur EP liegt in H2 im Median über SPY (16 von 24 Reihenfolgen), und dieser Vorsprung hängt an wenigen Titeln. O'Neil mit Stopp 3 ATR und Ausstieg bei QQQ unter SMA200 (20,3 / 15,6, −29; 15 von 24 über SPY) ist ein Zwischenstand der Suche und erst nach Blick auf H2 aufgefallen, also kein Beleg. *Über die 18 Long-Regelwerke, jede Regel einzeln (Zahl mit höherem Median, mittlere Änderung in Punkten p. a.):* ein Jahr halten 16 (+5,6), Kaufstopp bei schwachem QQQ 14 (+2,8, max. Verlust 7 Punkte kleiner), Vollausstieg bei schwachem QQQ 10 (+0,6, ebenfalls 7 Punkte kleiner), Aufbau 50/30/20 14 (+0,9), Verkaufsplan 50/30/20 12 (+1,0), stärkste Branchen 10 (+0,3), vor Quartalszahlen verkaufen 4 (−1,6); schädlich sind 4-%-Stopp, EMA10-Ausstieg und fünf gleich große Positionen. *Grenzen:* Optionen und Minuteneinstiege ohne Daten, Meldetage für 5.913 von 9.739 Titeln, H2 ist für spätere Auswahl verbraucht. *Entscheidung:* keine Regeländerung im Tageslauf.
- **Paper 2027 mit zwölf Referenzen (06.12.2026, Owner):** Protokoll SF6-PAPER-2027 1.3.0 nimmt Turtle System 2 mit Korrelationsgrenze (TUR-LIMIT6/10, Gruppen `RAW-126-COMPLETE-70-50`) als zwölfte Referenz auf. Die Grenze wirkt nur dort, weil die Tagesliste keine Positionen führt. Die elf bisherigen Referenzen und ihre Pins sind unverändert; die Aktivierung nennt 1.3.0. Forschung, nicht zertifiziert.
- **Weinsteins Gruppenregel im Tageslauf (29.11.2026, Detektoren `sf8-detectors-1.1.0`, `product/group-trend.mjs`):** C04/C05 werden nicht mehr Kandidat, wenn die Gruppe (SEC-SIC3 aus `sic-peer-taxonomy-v1`, gleichgewichteter Wochenindex aus `discover-series-long`, mindestens 5 Mitglieder) nicht über ihrer steigenden 30-Wochen-Linie liegt. Lesart (Quelle: „kein Kauf in einer negativen Gruppe“): eine unbekannte Gruppe ist nicht negativ und sperrt nicht; die Forschung rechnet dieselbe Lesart (`TECHNO_RULES.WEINSTEIN_*.unknownGroupPasses`). Nach dieser Modelländerung ist die erste Veröffentlichung des Tageslaufs manuell (Vertrag C4).
- **Auswahl und Marktlage von Darvas, BGU und Kullamägi im Tageslauf (06.12.2026, Detektoren `sf8-detectors-1.2.0`, `product/techno-rules.mjs` `sf8-techno-rules-1.0.0`):** Die bisher manuellen Quellregeln laufen jetzt automatisch. Es sind dieselben Regeln wie in der Forschung (`TECHNO_RULES`/`ENGINE_SPECS`, ein Test hält sie gleich), fail closed. C03 Darvas: Branchenführer (oberstes Fünftel der SIC3-Gruppe nach 252 Sitzungen bis zum Vortag) + Gruppe über steigender 30-Wochen-Linie + EPS und Umsatz des letzten gemeldeten Quartals über Vorjahr + SPY über steigender 200-Tage-Linie (DAR-SF-SELECTION, DAR-SF-MARKET). C12 BGU: Führer + Gewinn + SPY-Aufwärtstrend (MOKA-SF-BGU-CONTEXT). C08 Kullamägi: Führer + Marktfilter SMA10 > SMA20, beide steigend. Marktlage aus der veröffentlichten SPY-Reihe (`discover-series/ref_SPY.json`); die Methodenkarte sagt, wenn der Markt aus ist. Pocket Pivot bleibt ohne Auswahl (schadete im Vorher/Nachher), Minervinis Gewinnbedingung folgt erst nach eigenem Forschungslauf. Vorher → nachher am 04.12.2026: C03 243 → 0, C08 46 → 0, C12 117 → 0 (Liste gesamt 2.278 → 1.872), weil SPY (728,08) unter der 200-Tage-Linie (734,6) und SMA10 unter SMA20 liegt; mit eingeschaltetem Markt wären es 8, 23 und 12. *Lesart:* Die Marktlage gilt als erfüllt nur am Schluss des Signaltags; fehlt SPY am Stichtag, ist der Markt unbekannt und die Methode zeigt nichts. Nach dieser Modelländerung ist die erste Veröffentlichung manuell (Vertrag C4).
- **Alle 13 Methoden live (Owner 28.11.2026):** Im Produkt gibt es kein „in Forschung“ mehr; jede Methode erkennt täglich Kandidaten und trägt „Getestet · Forschung, nicht zertifiziert“ (`screener-export.mjs#V1_METHODS`, `sf-research.js`). Die Minervini-Übersetzungen gelten als Originalquelle; der Hinweis „Nur übersetzte Quellen“ entfällt bei C06/C07. Echte Grenzen bleiben sichtbar (z. B. kein Stopp in der Quelle bei C11, Chart-Modell bei C09/C10, IBD-RS ohne Daten bei C06). Die Lesarten-Datei vom 04.11. (V1 = Top 5) bleibt als Reihenfolge der historischen Tests stehen; Zertifizierungskriterien (CC-1 usw.) sind unverändert.
- **Diagnose der hohen Jahresverluste (27.11.2026, Modus `diagnose`, `research/run-st-diagnose.mjs`, Läufe 46007837577 und 46007862290, DEV, versiegelt):** Die Buchhaltung ist korrekt; die Verluste von C01, C02, C03, C08 und C13 entstehen aus dem Messaufbau. (1) Darvas: Einstieg und Stopp liegen 2 Cent auseinander; mit PESSIMISTIC auf Tagesbalken entsteht ein Umschlag von rund 195 je Jahr, und die Kosten fressen den größten Teil des Kapitals. (2) Holy Grail und Kullamägi: enge Stopps mit derselben Annahme. (3) Turtle: eine Einheit mit 1 % Risiko ist ohne Hebel ein Drittel bis die Hälfte des Kontos, das Depot hat 1–3 Titel und das Ergebnis hängt an wenigen Trades. (4) Die gemeinsame Engine wählt bei knappem Kapital per Hash statt nach Stärke. Mit günstigen Kosten (3 bp Slippage, 1 bp Gebühr), optimistischer Tageskerze und Turtle-Einheiten mit 0,25 % Risiko verschwinden die Jahresverluste bei C01–C03 und C13; keine Methode schlägt SPY. Die Auswahl der 5 stärksten Signale am Tag hilft Darvas und Turtle und schadet Weinstein und BGU; sie wird nicht pauschal übernommen. Der TraderFox-Block (nur Überlebende, heutige Top 1000, keine Kosten, beste Variante nachträglich) hebt jede Methode um 6 bis 37 Prozentpunkte je Jahr, den größten Teil davon die Auswahl der heute größten Titel; zwei Methoden liegen dann über SPY. Entscheidung (Steuerung nach Owner-Auftrag): Referenzen und Engines bleiben unverändert; eine neue Referenz mit Kostenstufe LOW, Turtle-Größe für Aktien und Minutenauflösung der Tageskerze für C03/C13 kommt nur als eigener PR mit Vorher/Nachher; Renditezahlen bleiben intern.

- **Aktienseite, Trade-Entwicklung (Owner-Wunsch 07.11.2026):** Offene Modellpositionen zeigen weiter die Karte mit Balken Stop – Einstieg – Schluss, „Luft bis zum Stop“ und %-Pille; abgeschlossene Einträge im Protokoll und der Ausstieg im Chart tragen jetzt die realisierte Entwicklung Einstieg → Ausstieg (Plus neongrün, Minus rot). Hält das Musterdepot die Aktie nicht, sagt die Seite das ausdrücklich. Eine Rückkehr nach einem Warnzeichen heißt im Protokoll „Warnzeichen vorbei“ statt fälschlich „Modell steigt ein“. Anlass: Der Owner-Screenshot ohne Balken zeigte ABBV (Donchian 07.10. 269,66 $ → 06.11. 280,94 $, keine offene Position), nicht ADP; ADP (Donchian offen seit 15.10. zu 288,29 $, Stop 282,73 $) zeigte die Karte durchgehend, die Daten sind konsistent.

- **Oberfläche nach „App-Konzept 2“ (Owner-Freigabe 14.11.2026):** Alle Supertrader-Seiten zeigen dieselben Angaben als Kacheln, Schienen und Grafiken (Trichter der drei Stufen, belegte Plätze je Musterdepot, Zonenleisten, Ringe); Erklärungen und Details öffnen sich beim Antippen im Fenster (`supertrader/assets/st-redesign.js`, Bausteine aus `assets/vu-ui.js`). Nur Darstellung: Methoden, Regeln, Stufen, Zustände und Zahlen kommen unverändert aus den Artefakten; neu sichtbar sind allein bereits veröffentlichte Werte (Marktlage aus `market.json`, „Neu heute“ aus `summary.json#changes`, Plätze aus `portfolio.json`). Auch die Kandidatenliste einer Methode (`?sf=Cxx`, `sf-research.js` mit `STRedesign.kit`: Kopfkachel, Stufen als Zahlenkacheln, je Kandidat eine Kachel, Angaben und modellierter Ablauf im Fenster) und das historische Beispiel (`/supertrader/beispiel/`, `st-redesign.js#replay`) folgen diesem Aussehen; fehlt ein Baustein, bleibt die vorige Oberfläche. Die eigenen Module und Stylesheets lädt `supertrader.js` mit einer gemeinsamen Kennung (`ASSET_V`, bei Änderungen an `supertrader/assets/*` erhöhen), damit nach einer Veröffentlichung kein neues Modul auf ein altes Stylesheet trifft.

Der Tagesstand des Strangs steht in `docs/archiv/neustart/B-supertrader.md`.

---

## 1. Integrierte PRs der letzten Runde (01.–02.11.2026)

Jeder PR wurde mit gesperrtem Head-SHA und erst nach grüner Pflicht-CI auf aktuellem `main` gemergt.

| PR | Merge-Commit | Inhalt |
|---|---|---|
| #1219 | `f0fd146` | Quant-Wochenreihen-Tests vom wachsenden Datenstand entkoppelt (7 veraltete Tests) |
| #1199 | `1dfffb0` | Pages-Auslieferung auch nach dem SF8-Tageslauf |
| #1217 | `6d065c3` | Rückfall-Zeitplan 30./31.10. belegt (Doku) |
| #1239 | `08edec9` | Discover NL5: Technical-Stufe in der exakten Alarm-Liste (Owner-Freigabe 02.11.) |
| #1200 | `ca236fd` | Betriebsstand nach #1137/#1146 (Doku) |
| #1191 | `f16c447` | Trailer `SF8-Code-Commit` = ausgecheckter HEAD |
| #1218 | `5a60e35` | SF8-Alarm auch bei Fehler vor dem Schritt `mode` |
| #1220 | `9493236` | Signale: Checkout an der Spitze des eigenen Zweigs (ADR-005) |
| #1198 | `3726911` | E2E-Prüfung des SF8-Tageswegs (`SF9_E2E=1`) |
| #1189 | `3fe4fe4` | historische Infrastruktur, Datenseite (PIT-Universum, Identität, Delisting, Abdeckung) |
| #1196 | `2d30160` | Zertifizierungsvorbereitung TOP5, Plan 1.1.1 |
| #1190 | `659df6c` | historische Infrastruktur, Ausführungsseite (Stops, Delisting-Abrechnung, A/B) |

Früher integriert: #1137 (`93884b3`) und #1146 (`f2c2ce8`), Kandidaten-Tageslauf und Core-Dauerbetrieb.

---

## 2. Die 13 Strategien: tatsächlicher Forschungsstatus

**Für alle 13 gilt:** `LIVE_NOT_APPROVED`, `DIAGNOSTIC_NOT_CERTIFIED`, `VALIDATED_TRADE_SIGNAL` gesperrt (`LOCKED_FOR_ALL_13`), keine Orders, keine Broker-Anbindung. Keine Methode ist zertifiziert. CC-5 (Corporate-Action-Quelle) und CC-8 (Paper 2027) sind für alle offen. Quelle der Matrix: [SUPERTRADER_9_CERTIFICATION_READINESS.md](SUPERTRADER_9_CERTIFICATION_READINESS.md), Abschnitt „Kompakte Matrix“.

Kandidaten im veröffentlichten Stand vom 30.10. (Commit `b7c4e9e`, Stufen CHART / CONFIRMED / MODELED):

| | Methode | Zustand / Messklasse | CC erfüllt | CC offen | Kandidaten 30.10. | Vorbereitung |
|---|---|---|---|---|---|---|
| C01 | Turtle S1 | RCWE / FULL_DIAGNOSTIC | 2,3,6,7 | 1,4,5,8 | 36 / 294 / 0 | TOP5 (#1196) |
| C02 | Turtle S2 | RCWE / FULL_DIAGNOSTIC | 1,2,3,6,7 | 4,5,8 | 25 / 274 / 0 | TOP5 (#1196) |
| C03 | Darvas | RCWE / MECH_COMPONENT | 2,4,6,7 | 1,3,5,8 | 217 / 0 / 0 | TOP5 (#1196) |
| C04 | Weinstein Investor | RCWE / SCREEN_STATS | 1,2,6,7 | 3,4,5,8 | 456 / 0 / 0 | ALL13 (#1235, Draft) |
| C05 | Weinstein Trader | RCWE / SCREEN_STATS | 1,2,6,7 | 3,4,5,8 | 392 / 0 / 0 | ALL13 |
| C06 | Minervini SEPA | RCWE / SCREEN_STATS | 2,6,7 | 1,3,4,5,8 | 659 / 0 / 0 | ALL13 |
| C07 | Minervini Power Play | RCWE / SCREEN_STATS | 2,4,6,7 | 1,3,5,8 | 21 / 1 / 9 | ALL13 |
| C08 | Kullamägi Breakout | RCWE / SCREEN_STATS | 1,2,4,6,7 | 3,5,8 | 12 / 0 / 7 | TOP5 (#1196) |
| C09 | Kullamägi Episodic Pivot | VALIDATION_BLOCKED | – | 1–8 | 20 / 0 / 0 | ALL13 |
| C10 | Kullamägi Parabolic Short | VALIDATION_BLOCKED | 1 | 2–8 | 7 / 0 / 0 | ALL13 |
| C11 | Pocket Pivot | SOURCE_BLOCKED / SCREEN_STATS | 4,6,7 | 1,2,3,5,8 | 8 / 431 / 0 | ALL13 |
| C12 | Buyable Gap-Up | RCWE / SCREEN_STATS | 2,4,6,7 | 1,3,5,8 | 210 / 36 / 61 | TOP5 (#1196) |
| C13 | Holy Grail | SOURCE_BLOCKED | 4,6,7 | 1,2,3,5,8 | 40 / 152 / 0 | ALL13 |

RCWE = `RESEARCH_COMPLETE_WITH_EXCEPTIONS`. Die Spalte „CC erfüllt“ ist der Stand der Matrix vom 30.10. Seitdem hat keine Arbeit ein CC-Kriterium geschlossen. Die Vorbereitung prüft Regeltreue (Code gegen Quelle) und sagt nichts über Rendite oder Robustheit.

**Unveränderte Handelsparameter.** In Supertrader 9 wurde keine Handelsregel, kein Parameter, keine Engine und keine Registrierung geändert. Prüfbar ist das so:
- über die gepinnten Pläne (TOP5 1.1.1, `PINNED_PLAN_CONTENT_SHA256` in `cert-prep-top5.mjs`) und die Pins der Engine-Versionen;
- über die 24 registrierten Referenz-Hashes der historischen Studie (`verifyRegisteredReferences`).

---

## 3. Kandidatenpipeline, Veröffentlichungsvertrag, Aktivierung

### 3.1 Pipeline
- **Eine** Pipeline: `.github/workflows/supertrader-sf8-candidates.yml` mit Erzeuger `scripts/supertrader/source-faithful/product/`. Eine zweite gibt es nicht.
- **Wege:**
  - `mode=manual` (Dispatch, optional `commit=true` mit `expected_sha256`);
  - `mode=auto` (nur `main`). Angestoßen wird er aus `supertrader-signals.yml` nach der Nachtkette (Di–Sa 06:17 UTC); der Rückfall-Zeitplan ist `43 11 * * 2-6`.
- **Eingangsprüfung** (`input-gate.mjs`): Materialisierung und Stamm müssen aktuell sein, sonst Exit 3.
- **Datenqualität** DQ-SF8-1..8 (`core/data-quality.js`).

### 3.2 Veröffentlichungsvertrag `sf8-auto-publication-1.0.0`

C1–C7 stehen in [SUPERTRADER_9_DAILY_OPERATIONS.md](SUPERTRADER_9_DAILY_OPERATIONS.md#veröffentlichungsvertrag-sf8-auto-publication-100) (`publication-contract.mjs`, Tests SF9-PUB-1…7). Mögliche Ergebnisse:
- `PUBLISH` (genau ein Commit mit Trailern `SF8-*`);
- `SKIP_SAME_SESSION` (kein Commit, grün);
- `BLOCKED` (kein Commit).

Fail closed: Ein älterer Stand ersetzt nie einen neueren. Es gibt keine Hochstufung und nach einer Modelländerung keine automatische Veröffentlichung.

### 3.3 Aktivierungsvariablen (Repository-Variablen, nur der Owner setzt sie)

| Variable | Stand | Beleg |
|---|---|---|
| `SF8_CANDIDATES_ENABLED` | `true` (am 01.11. 13:20 UTC wirksam) | Lauf B 41310744985 hat committet. Der Job läuft nur, wenn `vars.SF8_CANDIDATES_ENABLED == 'true'` (Workflow Z. 56) |
| `SF8_AUTO_PUBLISH` | **nicht gesetzt** | Zeitplanlauf 41219160911 (31.10.): Jobs `skipped` |

**Aktivierungsweg (a)** (Owner-Entscheidung vom 01.11., [OWNER_APPROVALS §15](archiv/SUPERTRADER_9_OWNER_APPROVALS.md#15-owner-entscheidung-01112026-aktivierungsweg-a-für-sf8_auto_publish)):
- **Nachweis 1:** S1–S6 mit echten Lauf-IDs, Security Master 1.3.0 gültig, Registry ohne `activation`, Eingangsprüfung CURRENT. Erst dann `SF8_AUTO_PUBLISH=true`.
- **Nachweis 2:** S7 wird nach dem ersten erfolgreichen automatischen Lauf getrennt geprüft.
- S1–S7 und DQ-Regeln bleiben unverändert, nichts wird gelockert.

---

## 4. V1-Stabilitätskriterien S1–S7 (Definitionen unverändert)

Definitionen: `docs/archiv/2026/SUPERTRADER_8_ACTIVATION_READINESS.md`. Nur echte Läufe zählen.

| | Stand 02.11.2026 | Letzte geprüfte Läufe | Nächster Messpunkt |
|---|---|---|---|
| S1 (5 geplante Nachtläufe grün) | **3/5** | 40803128385 (29.10.), 40989532165 (30.10.), 41156681821 (31.10.) | Nachtläufe Mo 02.11. 22:30 und Di 03.11. 22:30 UTC (`30 22 * * 1-5`) |
| S2 (kein Heil-Dispatch) | bisher erfüllt | letzter Heil-Dispatch 40459929703 (27.10.), also davor | mit S1 |
| S3 | erfüllt | – | – |
| S4 | **erfüllt** (31.10.) | 41192838845, 41207577526; DQ-PX-4 danach 0 | – |
| S5 (2 SEC-Montagsläufe grün) | **1/2** | 40339879235 (26.10., grün) | Montagslauf 02.11. (Zeitplan, bisher ~14:30 UTC) |
| S6 (Security Master gültig) | **nicht erfüllt** | Stamm vom 11.09. | Quant H1 (#1240), Frist Laufdatum 10.11. |
| S7 (Datenqualität ohne ERROR) | **nicht erfüllt**, kein Nachweis vorweggenommen | wird nach dem ersten automatischen Lauf gemessen | Nachweis 2, §3.3 |

Lokal auf `main` 659df6c sind DQ-TW-1..8 und DQ-SF8-1..7 PASS. Für S7 zählt das nicht, denn es ist kein automatischer Lauf.

---

## 5. Kandidatenzahl, Datenstand, DQ-Nachweise

- **Veröffentlicht:** `supertrader/data/sf-candidates/`, Stand **2026-10-30**, Commit `b7c4e9e` (01.11.):
  - Lauf A 41310414650 ohne Commit, Lauf B 41310744985 mit Commit;
  - Fingerabdruck `bf75eb0903982b0819eaf9b7e61bbfa22b7d05735677371b26a6b9d69a175f80`;
  - `summary.inputs.inputsSha256` `d1b078f2…3599`.
- **Zahlen:** 3.368 Kandidaten, davon 2.103 CHART, 1.188 CONFIRMED und 77 MODELED. `validatedTradeSignal` 0, `rejectedRecords` 0.
- **Titel:** 5.102 Titel, davon 2.943 PASS, 2.037 CAP und 122 FAIL.
- **FAIL-Gründe:** SESSIONS 103, FRESHNESS 12, PRICE_PARITY 12, IDENTITY_ACTIVE 7.
- **DQ-SF8-1..8 PASS** in Lauf A und Lauf B (DQ-SF8-8 0/3.368). Lokal auf `main` 659df6c PASS:
  - DQ-SF8-1..7 (DQ-SF8-8 nicht separat ausgewertet);
  - DQ-TW-1..8 (DQ-TW-3 0/5.661).
- Der Stand veraltet mit jeder Sitzung, solange `SF8_AUTO_PUBLISH` nicht gesetzt ist. Dann wird DQ-SF8-8 wieder rot. Das ist erwartet und keine Regelabweichung ([DAILY_OPERATIONS](SUPERTRADER_9_DAILY_OPERATIONS.md), „Bekannte Folge“).

---

## 6. Historische Backtest-Infrastruktur und V13-Archiv

**Auf `main` (#1189, #1190):** `research/st9-hist-universe.mjs` und `research/st9-hist-execution.mjs` mit:
- Point-in-Time-Universum (`membersAt`, `assertPointInTime` fail closed);
- Dubletten je `securityId` über `core/identity.js`;
- Delisting-Ausgänge mit Zensierung und Abdeckung je Jahr;
- Ausführungsaudit: Stop bei Gap zur Eröffnung, verpasste Minervini-Stops;
- A/B-Diff, Neu-Hash der 24 registrierten Dateien, Eingabe-Fingerabdruck einschließlich sec-pit (fehlt sie, Exit 3).

Details: [SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md](SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md), Studie: [SUPERTRADER_9_V13_DELISTED_REUSE.md](SUPERTRADER_9_V13_DELISTED_REUSE.md), Registrierung `st9-v13-delisted-registration-1.0.0.json` (eingefroren).

**Es gibt keinen Lauf auf echten Daten und kein Ergebnis.** Alle Tests sind synthetisch.

**V13-Archiv** (privat, R2; Einzelheiten in [QUANT_FINAL_HANDOVER §F](quant/QUANT_FINAL_HANDOVER.md)):

| Generation | Stand | Verwendung |
|---|---|---|
| 1.2.0 | Präfix `research-snapshots/quant-v13/archive-1.2.0/`, Runner-Restore 41073334070 | wird gelesen, auch von #1234 |
| 2.0.0 | neu erzeugt, Hex-Schlüssel, unabhängige Wiederherstellung 41399476800 | #1241, Draft |

- Bei 1.2.0 kürzte die alte Schlüsselerzeugung den Teil `v13-raw` auf 18 Byte. Er ist trotzdem lesbar.
- Der private Schlüssel liegt **nur** im Actions-Secret `V13_ARCHIVE_PRIVATE_KEY`. Das Secret nicht überschreiben und keinen neuen Schlüssel erzeugen.
- V13-Ergebnisse sind intern. Entschlüsselte Reihen und vollständige private Kursreihen gehören nicht ins Repository.

**Voraussetzungen für einen echten Studienlauf:**
- #1234 mit Owner-Freigabe und Auslösung durch den Owner;
- Secrets `VU_HISTORY_S3_ENDPOINT`, `VU_HISTORY_S3_BUCKET`, `VU_HISTORY_S3_ACCESS_KEY_ID`, `VU_HISTORY_S3_SECRET_ACCESS_KEY` und `V13_ARCHIVE_PRIVATE_KEY`;
- sec-pit r12 im Snapshot-Speicher;
- Archivgeneration festgelegt;
- ändert sich eine der 24 registrierten Dateien (etwa `core/identity.js`), ist eine neue Registrierung nötig.

---

## 7. Zertifizierungsvorbereitung und verbleibende fachliche Blocker

- **TOP5 (#1196, auf `main`):**
  - Prüfplan `CERT-PREP-TOP5-PLAN.json` 1.1.1, Prüfer `cert-prep-top5.mjs` (`sf9-cert-prep-check-1.1.1`), Tests `sf-cert-prep-top5.test.mjs` 33/33.
  - Regeltreue auf dem PR-Head: C02 17/17, C01 14/14, C08 15/15, C12 14/14, C03 16/16. **Der Nachweis auf dem Referenz-Commit steht noch aus.**
  - Auslegungsbefunde: F-TUR-ADD-UNIT-N, F-KK-ADR-DENOMINATOR, F-DAR-SAME-BAR-ORDER, F-DAR-Q7-READING.
  - **Nachtrag Plan 1.1.2 (02.11.2026):** Die vier Befunde stehen als Text im Vertrag. Owner-Fragen offen: FP-KK-ADR-DENOMINATOR-STATUS (`KK-SF-BO-STOP` bleibt bis dahin `SOURCE_EXACT`) und FP-DAR-Q7-READING. X-LEDGER und C12-LEDGER sind erledigt: `source-ledger.json` führt die acht Quellen, nicht belegte Felder sind gekennzeichnet. Code-Fingerabdrücke und Golden-Case-Ergebnisse unverändert; Details in [SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md](SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md) §3.1.
  - Die Abhängigkeit vom Dokument aus #1148 ist an dessen SHA-256 gebunden. Liegt die Datei unverändert auf `main`, meldet der Prüfer `PRESENT_MATCHING_PR_1148`.
- **ALL13 (#1235, Draft):** die übrigen acht Methoden.
  - 26 CP-Tests; 41 von 41 Gegenproben werden rot.
  - Befunde F-MIN-WORDING-UNCHECKED, F-WEIN-TRAIL-AT-OR-ABOVE, F-WEIN-MA-GATE-EQUALITY, F-PP-STOP-STATUS-SPLIT.
  - Nachzug nötig, siehe §0, Priorität 2.
- **Blockerklassen:**
  - (a) lösbar, im Repository;
  - (b) Security Master;
  - (c) V13 bzw. Survivorship;
  - (d) Owner oder Quelle.
- **Querschnittsblocker** (Readiness-Matrix, Abschnitt „Querschnittsblocker“):
  - CC-5: Corporate Actions, siehe §7.1.
  - CC-8: Paper 2027. SF6-PAPER-2027 1.1.0 ist vorbereitet, aber nicht aktiv.
  - Survivorship vor 2009.
  - PIT-Stammdaten im Produktlauf.
  - PIT-Branchen- und Korrelationsgruppen (CC-4 für C01, C02, C04, C05).
  - Übersetzte oder Sekundärquellen (CC-1).
  - Ermessensregeln (CC-3).
  - Lizenzdaten: IBD-RS, NYSE-Breite, SIP-Minuten, Borrow.

### 7.1 Die 83 Corporate-Action-Quarantänefälle

- 83 referenzexponierte DQ-K5-Sitzungen, dedupliziert über alle Referenzen.
- Die EDGAR-Regelsätze 1.4.0–1.4.3 mit Exhibits bestätigen **keine** als Split; belegt sind nur 2 echte Bewegungen (DQ-K3). Der Tiingo-Splits-Endpunkt antwortet mit HTTP 403.
- **Regel E1:** Die Quarantäne zählt nie; sie wird nicht umgangen. Die Fälle bleiben gesperrt, bis eine lizenzierte, faktortragende CA-Quelle die Abnahme besteht:
  - mindestens 90 % Event-Treffer;
  - mindestens 95 % exakte Ratio;
  - 0 Falsch-Positive;
  - mindestens 85 % Abdeckung 2008–2017.
- Danach braucht es einen Daten-PR, Snapshot-Generation 3 und Neuläufe gegen dieselben Referenz-Hashes.
- Belege: `SUPERTRADER_6_V4D1_CONTAINMENT.md`, `SUPERTRADER_7_EDGAR_CA_CHECK.md`, `SUPERTRADER_7_EDGAR_EXHIBITS_1_4_2.md`, `SUPERTRADER_7_TIINGO_SPLITS_PROBE.md`, `SUPERTRADER_7_OWNER_DECISIONS_E7.md`.

### 7.2 Ausführungsvertrag und Ledger-Orakel (Strang U, Teil 2, 10.11.2026)

Reine Schattenprüfung, Forschung, nicht zertifiziert. Keine Änderung an Engines, Strategien, Gates, Golden-Hashes; keine Holdout-Läufe. Orakel: `scripts/quant/oracle/ledger_oracle.py` (Python, exakte Bruchrechnung, liest keinen Engine-Code), Fälle `ledger_cases.py` (28 synthetische Fälle: W01–W14 Wochen-Ledger, S01–S14 Tagesbalken), Runner `run-js-ledger.cjs` / `run-js-daily.mjs` (schreiben nur nach `--out`), Test `scripts/quant/tests/test_ledger_oracle.py`. Das Wochen-Ledger steht im [Quant-Handover](quant/QUANT_FINAL_HANDOVER.md).

**Buchungssemantik im Vergleich** (aus dem Code gelesen; „nicht geprüft“ = in diesem Lauf nicht verglichen):

| Aspekt | `simulator.mjs` + `backtest.mjs` (Darvas, Turtle/Donchian) | `rotation-52w.mjs` | `source-faithful/runner/run-research.mjs` |
|---|---|---|---|
| Order/Fill | Bestätigung per Schluss, Einstieg zur nächsten Eröffnung; `BUY_STOP_INTRADAY`: `max(Open, Trigger)` | Monatsentscheidung, Ausführung zur Eröffnung | Einstiegs-/Ausstiegsfill aus der Komponentenstudie |
| Slippage | im Preis (`·(1±s)`) | im Preis | im Preis, Gebühr multiplikativ |
| Gebühr | Legacy-Standard: nur in `closeTrade` (−2 bps additiv vom Einzelertrag), **nicht** im Portfolio-Cash; Opt-in `cfg.commissionBps` bucht sie je Seite (U2-F1). Produktiv (`runPortfolioTR`): 1 bp je Seite im Cash | je Seite auf den Umsatz, im Cash | je Seite multiplikativ |
| Stop | `min(Stop, Open)·(1−s)`; im Einstiegsbalken eindeutig bei Open > Stop | nicht geprüft | nicht geprüft |
| Spread | keiner | keiner | keiner |
| Split | adjustierte Reihe + `rescaleSignal` (Levels ×Faktor, Rendite gleich) | nicht geprüft | nicht geprüft |
| Dividende | nicht gebucht (Reihe) | `book.dividends` | nicht gebucht im Ausschnitt |
| Delisting / offen am Serienende | Legacy-Standard: nicht gebucht (U2-F2); Opt-in `collectTrades(..., { openAtEnd: 'MARK' })` bewertet zum letzten Schluss. Produktiv (`analyze.mjs`): `OPEN_AT_END_MARK` | Szenarien S0… | `OPEN_AT_DELISTING`, 0,7 · letzter Schluss |

**Abweichungsmatrix.** Wochen-Ledger W01–W14: 0 Abweichungen (Cash, Equity, Stück, Gebühren, Umsatz, Kennzahlen bis 1e-9). Tagesbalken-Fälle S01–S14, jede beobachtete Abweichung im Fall deklariert:

| Fall | Klasse | Befund |
|---|---|---|
| U2-F1 / S14 → S16 | Fehler im Legacy-Referenzpfad, behoben als Opt-in | `backtest.mjs#runPortfolio` buchte keine Gebühr (1 bp je Seite); `describeExecution` verspricht „Gebühren und Slippage auf Kauf und Verkauf“. Beispiel S14: 2,16 USD auf 100 000 USD. **Der produktive Pfad `validation/portfolio.mjs#runPortfolioTR` (Backtests, `model-portfolio.mjs`, `snapshot/replay.mjs`) bucht die Gebühr bereits**; betroffen war nur die Legacy-Referenz, gegen die C2 prüft und die eingefroren bleibt. |
| U2-F2 / S13 → S15 | Fehler im Legacy-Referenzpfad, behoben als Opt-in | `collectTrades` übernahm nur abgeschlossene Signale: am Serienende oder bei Delisting offene Positionen fielen weg (Survivorship). Produktiv markiert `validation/analyze.mjs` sie mit `OPEN_AT_END_MARK`; betroffen war wieder nur der Legacy-Pfad. |
| S01, S07, S08, S10 | wie U2-F2 | Am Fensterende offene Position im Legacy-Standard nicht gebucht; S10 zusätzlich Mehrdeutigkeit (unten). |
| S11 | Erlaubte Variante (konservativ) | Öffnet der Einstiegsbalken unter dem Stop, steigt über den Trigger und schließt unter dem Stop, verkauft die Engine zu `Open·(1−s)` (93), belegbar wäre `Stop·(1−s)` (95): 2,1 % ungünstiger, nie günstiger als belegbar. |
| S10 | Datenmehrdeutigkeit | Hoch > Trigger, Tief < Stop, Schluss > Stop: Reihenfolge nicht belegt. Die Engine kennzeichnet `sameDayOrder = AMBIGUOUS`; Neutralvariante bleibt offen, `PESSIMISTIC` steigt zum Stop aus. Beide Varianten stimmen mit dem Orakel überein. |

Kostenformen je Round Trip (+20 %, 10 bps Slippage, 1 bp Gebühr): `SLIPPAGE_AS_COST` (research-portfolio) und `MULTIPLICATIVE` (rotation-52w, Source-Faithful) unterscheiden sich um weniger als 1e-6, `ADDITIVE_FEE` (Simulator) um weniger als 5e-5; erlaubte Varianten. Ohne Gebühr im Portfolio-Cash fehlt die volle 2-bp-Lücke (U2-F1).

Grenzfälle als Test gepinnt: Eröffnung genau auf dem Stop ergibt keinen Einstieg (`!(open > stop)`), Tief genau auf dem Stop löst aus (`<=`), Hoch genau auf dem Trigger löst keinen Kauf-Stop aus (`>`), Gap unter den Stop später als am Einstiegstag füllt zur Eröffnung.

**Korrektur U2-F1/F2 (Owner-Auftrag 10.11.2026, eigener PR).** Die Korrektur ist ein Opt-in; der Standard bleibt Byte für Byte der alte Legacy-Pfad, weil eingefrorene Referenzen (C2-Gleichheit `runPortfolioTR` gegen `runPortfolio`, Runden 8–15) daran hängen und kein Test eine Änderung der Standardwerte verlangt. `runPortfolio(trades, priceOf, cal, { ...PORTFOLIO_DEFAULTS, commissionBps: 1 })` bucht die Gebühr (Stück = Cash / (Preis · (1 + Gebühr)), Erlös · (1 − Gebühr), Feld `commissions`); `collectTrades(strategy, contexts, { openAtEnd: 'MARK' })` nimmt offene Positionen mit einer Bewertungszeile `OPEN_AT_END_MARK` (zum letzten Schluss, auch nach Delisting) auf; `runPortfolio` lässt sie offen und bewertet sie. Beweis: `scripts/quant/tests/test_ledger_oracle.py` (S15/S16: Orakel = korrigierter Legacy-Pfad = `runPortfolioTR`, 1e-12) und `scripts/supertrader/tests/backtest-ledger-opt-in.test.mjs`. Forschung, nicht zertifiziert; keine öffentliche Aussage.

Vorher/Nachher auf synthetischem Panel (24 Zufallsreihen, 900 Handelstage, 4 delistet, 100 000 USD; Strategien unverändert, nur der Ledger unterscheidet sich; keine Produktionsdaten). Gesamtrendite / maximaler Drawdown:

| Strategie | offen markiert | alt (Legacy) | nur Gebühr (F1) | nur Offene (F2) | beides |
|---|---|---|---|---|---|
| Darvas Box 3.0.0 (Buy-Stop) | 3 | 46,92 % / −5,07 % | 46,11 % / −5,14 % | 55,07 % / −5,07 % | 54,22 % / −5,14 % (Gebühr 656 USD) |
| Turtle S1 (Donchian 2.0.0) | 6 | 39,40 % / −8,35 % | 38,46 % / −8,46 % | 40,23 % / −8,35 % | 39,28 % / −8,46 % (770 USD) |
| Donchian 1.1.0 | 7 | 78,25 % / −3,80 % | 77,41 % / −3,81 % | 83,54 % / −3,13 % | 82,68 % / −3,15 % (610 USD) |

Lesart: Die Gebühr kostet auf dem Panel rund 0,8–0,9 Prozentpunkte Gesamtrendite; die Bewertung offener Positionen ändert das Ergebnis in beide Richtungen und hängt am Panel (hier gewinnen die offenen Positionen). Die Zahlen sind ein Funktionsnachweis, keine Aussage über echte Märkte. Auf Produktionsergebnisse hat die Korrektur keine Wirkung, weil diese `runPortfolioTR` nutzen.

---

## 8. Offene PRs

### 8.1 Supertrader 9, nicht freigegeben

| PR | Branch | Inhalt | Abhängigkeiten vor einem Merge |
|---|---|---|---|
| #1233 | `…-hist-turtle-stops` | unabhängige Prüfung der Turtle-Einheitsstopps (`st9-hist-execution` 1.1.0) | main `122f5d9` eingemergt (Head `f12855d`, 02.11.), Gate A und volle Suite lokal grün; offen: Review, Owner-Freigabe. Nach dem Merge Evidenzdokument neu erzeugen (§12.1) |
| #1234 | `…-hist-v13-workflow` | Workflow `supertrader-st9-v13-study.yml`: nur manuell, Ergebnisse verschlüsselt, Hex-Datenschlüssel | main `122f5d9` eingemergt (Head `5c31527`, 02.11.), lokal grün. Liest Archiv 1.2.0, nach #1241 auf 2.0.0 umstellen. Owner muss Secrets bestätigen und auslösen. ADR-005 prüfen |
| #1235 | `…-cert-prep-rest` | Zertifizierungsvorbereitung ALL13 (Head `eacfc9e`) | Konflikt gelöst (Merge, Prüfer 1.2.2), `token` → `sourcePhrase` im ALL13-Plan 1.0.1, Pins neu; offen: Review, Owner-Freigabe |

### 8.2 Überholte Supertrader-Drafts (nicht mergen, Schließen nur durch Owner)

| PR | Branch | Inhalt |
|---|---|---|
| #1142 | `…-v13-study` | V13-Studie, übernommen in #1189 |
| #1141 | `…-content-hash` | Security-Master-Fingerabdruck, Quant-Bereich, nicht weiterverfolgt |
| #1156 | `…-sec-alarm` | SEC-Consumer-Alarm, außerhalb Gate A |
| #1099 | `supertrader-8-…-v1-status` | V1-Stand vom 29.10., abgelöst durch §4 dieses Dokuments |

Vor einem Schließen bitte im PR prüfen, ob dort noch etwas gebraucht wird.

---

## 9. Produktübergreifende CI- und Browser-QA-Fehler (bekannt, nicht Supertrader)

| Befund | Seit | Zuständig | Wirkung |
|---|---|---|---|
| **Discover Frontend Quality Gates rot** (`discover-frontend-ci.yml`) | 30.10. 17:14 (letzter grüner Lauf 41020282982, 30.10. 07:28) | Discover/Quant-Sitzung (Befund übergeben am 02.11.) | betrifft nur PRs mit Discover-Pfaden |

Zum Discover-Befund:
- Die Direktroute `rheinmetall` (`/discover/#/s/EUROPE/ref_RHM_DE_XETR`) zeigt „Europa noch nicht verfügbar“ (`discover/ui/europe.js`), erwartet ist eine Rheinmetall-Seite. Zusätzlich fehlt in WebKit der Zeitraumtext im Chart (`390-dark-webkit chart range updates evidence`).
- Letzter main-Lauf: 41398352081 auf `08edec9`.
- Zu klären ist, ob die Europa-Sperre beabsichtigt und die QA-Erwartung damit veraltet ist, oder ob ein Datenfehler vorliegt.

**Sonst auf `main` 659df6c lokal grün, jeweils ohne Fehler:**

| Suite | Tests |
|---|---|
| Quant | 3.857 |
| Core | 308 |
| Discover | 581 |
| Technical | 61 |
| Supertrader | 1.014 |
| Screener | 46 |
| SF9-E2E | 11 |

Dazu Python-Quant OK und Testisolation sauber. In der CI waren Quant CI, Core, Technical-World und der Security-Master-Probelauf zuletzt grün. Gates und Pages liefen zur letzten Abfrage noch auf `3fe4fe4`.

**Bekanntes Fenster:** Zwischen dem Refresh-Commit der Nachtkette und dem Kandidaten-Commit ist DQ-SF8-8 rot, solange `SF8_AUTO_PUBLISH` nicht gesetzt ist. Das betrifft auch den Core-Zustandstest.

---

## 10. Schutzregeln und Freigabegrenzen (gelten unverändert weiter)

- **Kein Merge ohne ausdrückliche Owner-Freigabe.** Kein eigenständiger Merge bei neuen echten Blocking- oder Major-Befunden.
- **Gates werden nicht abgeschwächt:**
  - Gate A;
  - Schlüsselsuche;
  - DQ-SF8-1..8;
  - Veröffentlichungsvertrag C1–C7;
  - Eingangsprüfung;
  - Pins der Prüfpläne und der Studienregistrierung.
- **Keine Abschaltung der Datenqualität**, keine zweite Kandidatenpipeline, kein eigenständiger produktiver Daten-Refresh, der die Stabilitätskriterien umgeht.
- **Keine rückwirkende Parameteroptimierung** und keine Änderung an Handelsregeln, Engines oder Registrierungen nebenbei. Fachmodelle ändern sich nur in einem eigenen PR mit Vorher/Nachher (CLAUDE.md).
- **Keine Hochstufung** auf `VALIDATED_TRADE_SIGNAL` ohne vollständige Prüfung. Keine vorzeitige Zertifizierung.
- **Keine Live-Orders**, keine Broker-Aktionen, keine produktiven Migrationen ohne Freigabe.
- **Keine erfundenen historischen Ergebnisse.** Nur echte Lauf-IDs zählen als Nachweis.
- **Die 83 Quarantänefälle nicht umgehen** (E1).
- **Keine kostenpflichtigen Abrufe** ohne Freigabe.
- **Keine Schlüssel und Secrets im Repository oder in Logs.** Keine vollständigen privaten Kursreihen und keine entschlüsselten V13-Artefakte öffentlich. V13-Ergebnisse sind intern.
- **Security Master 1.3.0 gehört der Quant-Seite.** Keine konkurrierenden Änderungen.
- **Generierte Daten** (`supertrader/data`, `quant/data` …) nur über ihren Erzeuger.

---

## 11. Quellenverzeichnis

| Thema | Datei |
|---|---|
| Betrieb, Owner-Entscheidungen, Verlauf §1–§19 | [SUPERTRADER_9_OWNER_APPROVALS.md](archiv/SUPERTRADER_9_OWNER_APPROVALS.md) |
| Tageslauf, Vertrag, Inbetriebnahme | [SUPERTRADER_9_DAILY_OPERATIONS.md](SUPERTRADER_9_DAILY_OPERATIONS.md) |
| 13 Methoden, CC-1–CC-8, Blocker (gepinnt) | [SUPERTRADER_9_CERTIFICATION_READINESS.md](SUPERTRADER_9_CERTIFICATION_READINESS.md) |
| TOP5-Vorbereitung | [SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md](SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md) |
| Historische Infrastruktur | [SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md](SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md) |
| V13-Delisting-Vergleichsstudie | [SUPERTRADER_9_V13_DELISTED_REUSE.md](SUPERTRADER_9_V13_DELISTED_REUSE.md) |
| V1-Stand 30.10. (historisch) | [SUPERTRADER_9_V1_STATUS_20261030.md](archiv/SUPERTRADER_9_V1_STATUS_20261030.md) |
| Übergabe an Quant 30.10. (historisch) | [SUPERTRADER_9_QUANT_UEBERGABE_20261030.md](archiv/SUPERTRADER_9_QUANT_UEBERGABE_20261030.md) |
| V1-Kriterien (Definition) | [SUPERTRADER_8_ACTIVATION_READINESS.md](SUPERTRADER_8_ACTIVATION_READINESS.md) |
| Erste Veröffentlichung, Rückweg | [SUPERTRADER_8_FIRST_RELEASE.md](SUPERTRADER_8_FIRST_RELEASE.md) |
| Paper-Protokoll 2027 | [SUPERTRADER_6_PAPER_VALIDATION_PROTOCOL_2027.md](SUPERTRADER_6_PAPER_VALIDATION_PROTOCOL_2027.md) |
| Quant: Security Master, V13-Archiv | [quant/QUANT_FINAL_HANDOVER.md](quant/QUANT_FINAL_HANDOVER.md) |

---

## 12. Master Completion 3.0 (Stand 02.11.2026, `main` @ `122f5d9`)

Ergänzung, nichts oben ist umgeschrieben. Keine Handelsregel, kein Parameter, keine Engine, keine Registrierung, kein gepinnter Plan, kein CC-Kriterium und kein Veröffentlichungsgate ist geändert. Keine Secrets, kein R2, kein kostenpflichtiger Lauf, keine Variable, kein Merge.

**Evidenznachweis der 13 Methoden:** [SUPERTRADER_13_METHODS_EVIDENCE.md](SUPERTRADER_13_METHODS_EVIDENCE.md). Erzeugt von `scripts/supertrader/source-faithful/evidence/build-evidence-matrix.mjs` aus den committeten Quellen (Readiness-Artefakt und -Matrix, TOP5-Plan, Golden Cases, Paper-Protokoll, historische Infrastruktur, Kandidatenstand, §4 und §8.1 dieses Dokuments). Je Methode zehn Prüfdimensionen mit Status, Nachweis, Blocker und Zuständigkeit sowie die getrennten Statusdimensionen IMPLEMENTIERT … ZURÜCKGESTELLT. Test `sf-mc3-evidence-matrix.test.mjs`: Dokument = Erzeuger, 13 Methoden, ZERTIFIZIERT nur mit Beleg der Readiness, jeder Nachweispfad existiert. Ergebnis heute: keine Methode zertifiziert, fachlich validiert oder produktreif.

**Geschlossene Prüfdefizite (nur Tests):**
- `sf-mc3-causality.test.mjs`: Kausalität (`prepare`/`signalAt`/`eligibility` am Balken i nur aus 0..i) und Determinismus je Methode für C03–C08 und C11–C13 auf den eingefrorenen echten Reihen der SF8-Fixture, mit Gegenprobe. C01/C02 deckt `SF-TUR-TEMPORAL`. C09/C10 bleiben offen: Ihre Entscheidung fällt an der Eröffnung der Folgesitzung auf IEX-Minuten.
- `sf-mc3-product-wording.test.mjs`: keine Erfolgs-, Gewinn- oder Sicherheitsversprechen und keine Kaufaufforderung in allen Seiten, Skripten, Kandidatendateien und der Registry unter `supertrader/**`, mit Gegenproben. Ausgenommen sind das Literaturverzeichnis `sources.json`, ein zitierter Buchtitel und Wertpapiernamen Dritter.
- Lokal `cert-prep-top5.mjs --run-tests` auf `122f5d9`: Plan gültig, 0 Abweichungen, `PRESENT_MATCHING_PR_1148`, C02 17/17, C01 14/14, C08 15/15, C12 14/14, C03 16/16. Der Turtle-Code-Fingerabdruck auf `main` ist gleich dem in SF6-PAPER-2027 gepinnten Referenzwert (`89fbcf86…`). Für sf5 gibt es keinen Pin. Der formale Nachweis auf dem Referenz-Commit (`evidenceState` im gepinnten Plan) bleibt offen.

**S1 PR-Konsolidierung** (GitHub, 02.11.2026 ~10:25 UTC; nur gelesen, nichts geändert oder kommentiert; Mergebarkeit per `git merge-tree` gegen `main` `122f5d9`):

| PR | Zustand | Head | Stand des Zweigs | gegen `main` | CI auf dem Head | Abhängigkeit, nächster Schritt |
|---|---|---|---|---|---|---|
| #1148 | **gemergt** 02.11. 09:56 UTC | `50b415b` | – | – | – | Matrix byte-gleich auf `main` (`89a60269…cfde`), TOP5-Prüfer meldet `PRESENT_MATCHING_PR_1148` |
| #1233 | Draft | `08492df` | gestapelt auf hist-exec `53e13fb`, enthält weder `659df6c` noch #1219 | konfliktfrei | Core 41343673038 rot (Schritt Core-Tests), Quality Gates 41343673046 rot (Schritt Quant-2.0-Regression; Head liegt vor #1219, Ursache nicht weiter geprüft) | vor #1234; main einmergen, CI neu, Gate A, Owner-Freigabe |
| #1234 | Draft | `39ecbc8` | wie #1233 auf hist-exec | konfliktfrei; auch mit #1233 zusammen konfliktfrei (beide ändern `SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md`) | Core 41343953479 rot, Quality Gates 41343953541 rot | nach #1233; liest Archiv 1.2.0 (nach #1241 auf 2.0.0 umstellen); Owner bestätigt Secrets und löst aus |
| #1235 | Draft | `d798215` | gestapelt auf cert-prep, enthält `2d30160` (#1196) nicht | **Konflikt** in `cert-prep-top5.mjs` | Quality Gates 41344891387 rot | Konflikt lösen; Feld `token` kommt im ALL13-Plan 36-mal vor → `sourcePhrase`, neuer Pin mit Begründung; Review, Owner-Freigabe |
| #1142 | Draft, überholt | `39f24c5` | Basis `adbc2f0` | **Konflikt** (add/add in 4 Dateien der V13-Studie) | – | übernommen in #1189; Schließen nur durch Owner |
| #1141 | Draft, überholt | `78b33ed` | Basis `adbc2f0` | **Konflikt** in `quant/tests/security-master-content-hash.test.mjs` | – | Quant-Bereich, außerhalb Gate A |
| #1156 | Draft, überholt | `32c4c85` | Basis `99af26c` | konfliktfrei | – | Workflow `sec-consumer-fundamentals.yml`, außerhalb Gate A |
| #1099 | Draft, überholt | `fdb2567` | Basis `a2bfa48` | konfliktfrei | – | abgelöst durch §4 |

**S4 Produktreife (lesend):**
- Kandidatenstand `asOf` 30.10.2026: am 02.11. aktuell (letzte abgeschlossene Sitzung vor dem Laufdatum ist der 30.10.). Ab Laufdatum 03.11. liegt er eine Sitzung zurück, ab 05.11. ist DQ-SF8-1 rot (`maxLag` 2), solange `SF8_AUTO_PUBLISH` nicht gesetzt ist.
- Vertrag C1–C7: Code und Tests SF9-PUB-1…7 auf `main`; C7 erfüllt (Registry-Eintrag ohne `activation`). C1–C6 prüft jeder Lauf selbst.
- V1: unverändert wie §4. Seit 41156681821 gab es keinen weiteren geplanten Nachtlauf von `market-data-refresh.yml` auf `main` (geprüft 02.11. ~10:25 UTC). Damit bleibt S1 bei 3/5; die nächsten Messpunkte sind 02.11. und 03.11. 22:30 UTC. S5 wartet auf den Montagslauf vom 02.11. Nichts ist vorweggenommen.
- **Risiko Security Master:** Stamm `us-security-master-1.1.0` vom 11.09.2026 14:43 UTC. Letztes zulässiges Laufdatum ist der **10.11.2026**, ab dem 11.11. meldet die Eingangsprüfung STALE und jeder Kandidatenlauf endet mit Exit 3. Firmennamen: STALE ab 26.11.2026. Zuständig ist Quant (H1, #1240) mit Owner-Datum.

**Owner-Freigaben, die dieser Stand braucht** (Einzelheiten im Evidenzdokument, Abschnitt 5):
1. Security Master 1.3.0 produktiv vor dem Laufdatum 10.11.2026 (Quant H1, #1240).
2. `SF8_AUTO_PUBLISH` erst nach Nachweis 1 (§3.3).
3. #1233, #1234 und #1235 nach Nachzug und Review; der Lauf der V13-Studie mit Secrets und Archivgeneration.
4. Lesarten und Proxys vor dem Öffnen der Kennzahlen: PS-C01-READINGS, PS-C03-BOTTOM-START, PS-C08-SETUP-PROXY, PS-C12-READINGS. Dazu die Gruppenquelle PS-C02-CC4-GROUPS (E7-5).
5. Eine lizenzierte CA-Quelle (CC-5, E1) und die Aktivierung von SF6-PAPER-2027 vor dem 01.01.2027 (CC-8, mit Aufbewahrung).
6. Vertrags- bzw. Produkt-PRs: F-TUR-ADD-UNIT-N, F-KK-ADR-DENOMINATOR, F-DAR-SAME-BAR-ORDER, F-DAR-Q7-READING, C01/C02-PRODUCT-PLAN, X-LEDGER.

### 12.1 Nachtrag Master Completion 3.1 (P1, 02.11.2026)

- **#1233, #1234:** Die roten Läufe vom 01.11. (Core 41343673038, Quality Gates 41343673046 bzw. 41343953479/41343953541) liefen auf dem Merge mit der damaligen Basis hist-exec `53e13fb` (`bd22510 Merge 08492df into 53e13fb`). Rot waren `quant/tests/technical-ap8-l1.test.mjs` L1–L3 (Schritt Quant-2.0-Regression) und Core DQ-SF8 (Test 220): Artefakte bzw. Tests der alten Basis, nicht der PRs. Behebung: Merge von `main` `122f5d9` (konfliktfrei), keine Fachlogik geändert. #1233 und #1234 sind nicht gestapelt (gleiche Basis, disjunkte Abschnitte); ein Probemerge beider ist konfliktfrei.
- **#1235:** Konflikt in `cert-prep-top5.mjs` (nur die Prüferversion) per Merge gelöst, `sf9-cert-prep-check-1.2.2`. ALL13-Plan 1.0.1: Feld `token` → `sourcePhrase` (36 Parameter), Basis TOP5 1.1.1, Pins neu (`PINNED_ALL13_CONTENT_SHA256` `d45ee3d1…`, Datei `bd4dcc6e…`). `validateAll13` 0 Abweichungen, `--run-tests` 13/13 MET, `--mutation-probes` 41/41 ROT, Engines unverändert.
- **Evidenzdokument 1.1.0:** Klassen 1–4 der Blocker, Auswertung vorhandener Nachweise (E-REFCODE für C01/C02, E-SAMPLE für die statistische Aussagekraft), Branch-Nachweise gekennzeichnet. Zählung und Einordnung stehen im Dokument (Abschnitt 9), nicht hier. Nach dem Merge von #1233, #1234 oder #1235 erkennt der Erzeuger den neuen Stand selbst; das Dokument ist dann neu zu erzeugen (`--out`), sonst meldet `MC3-EV-DOC-EQUALS-GENERATOR` eine Abweichung.

### 12.2 Nachtrag Master Completion 3.2 (P3, 02.11.2026)

Keine Handelsregel, kein Parameter, keine Engine, keine Registrierung, kein CC-Kriterium, kein Gate, keine gepinnte Datei und nichts unter `supertrader/data` ist geändert. Kein Merge, keine Secrets, kein Lauf.

- **Evidenzdokument 1.2.0** (Erzeuger `st-mc3-evidence-matrix-1.2.0`, Basis `main` `fecb667`):
  - **Die drei OFFEN-Punkte** (Quellen-/Regeltreue von C06, C07, C09) sind eingeordnet, nicht gelöst. Ihr einziger technischer Anteil ist die ALL13-Vorbereitung #1235. Sie belegt Regeltreue-Tests, schließt aber CC-1 und CC-3 nicht; der ALL13-Plan führt `Cxx-CC1`/`Cxx-CC3` selbst als offen (Klasse d, Owner). Damit hebt #1235 die Dimension höchstens auf TEILWEISE (Teilbeitrag). Die Punkte sind BLOCKIERT, Klasse 1. Für C09 nennen Matrix und Plan auf `main` keinen CC-1/CC-3-Blocker; E-CC13 trägt ihn aus dem Readiness-Artefakt nach (ebenso CC-3 bei C10 und CC-1 bei C11, ohne Statuswechsel).
  - **Freigabepakete** (Dokument Abschnitt 10): Alle BLOCKIERT-Punkte stehen in zehn Paketen FP-ST-01 … FP-ST-10, je mit Entscheidungsfrage, Optionen, Empfehlung, Kosten- und Lizenzbezug (nur benannt), Voraussetzungen, Frist und Wirkung je Punkt. Einzige harte Frist: FP-ST-02, die Aktivierung von SF6-PAPER-2027 vor dem 01.01.2027 (erste Sitzung 04.01.2027). Test `MC3-EV-PACKAGES`: jeder BLOCKIERT-Punkt in genau einem Paket.
  - Zählung und Pakete stehen im Dokument (Kopf, Abschnitte 9 und 10), nicht hier.
- **Nach dem Merge von #1233, #1234 oder #1235** das Dokument im Merge-PR bzw. direkt danach neu erzeugen, sonst ist `MC3-EV-DOC-EQUALS-GENERATOR` rot:

  ```bash
  node scripts/supertrader/source-faithful/evidence/build-evidence-matrix.mjs --out docs/SUPERTRADER_13_METHODS_EVIDENCE.md
  node --test scripts/supertrader/tests/sf-mc3-evidence-matrix.test.mjs
  node scripts/supertrader/guard-protected-paths.mjs --base origin/main
  ```

  Die Zeile des PR in §8.1 darf nach dem Merge entfallen; der Erzeuger nutzt dann die feste Nummer (vor dem Merge bricht er weiter ab).
- **Probe-Merge** (lokal, Wegwerf-Branch, nicht gepusht und gelöscht): dieser Branch + #1233 `f12855d` + #1234 `5c31527` + #1235 `eacfc9e`, konfliktfrei. Vor der Neuerzeugung waren `MC3-EV-DOC-EQUALS-GENERATOR`, `-CLASSES` und `-MERGE-FORECAST` erwartungsgemäß rot. Nach der Neuerzeugung meldete `--check` MATCH. Ergebnis: Supertrader-Suite 1.109 Tests, 0 Fehler (12 übersprungen), Core 308/308.
  - Erwartete Zählung nach allen drei Merges, gleich der Vorschau in Abschnitt 10.4 des Dokuments: BELEGT 23, TEILWEISE 58, OFFEN 0, BLOCKIERT 49 (Klasse 1 14, Klasse 2 22, Klasse 4 13), Pakete unverändert. Der Ausgangsstand nach den Regeln 1.0.0 wird dann als BELEGT 22, TEILWEISE 49, OFFEN 16, BLOCKIERT 43 ausgewiesen.
  - Statuswechsel kommen nur aus #1233: Stopps/Slippage/Kosten von C01 und C02 TEILWEISE → BELEGT. #1234 und #1235 ordnen nur Blocker um (V13-Lauf wird Owner-Freigabe, ALL13 „auf main, noch nicht ausgewertet“).

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [SUPERTRADER_13_METHODS_EVIDENCE.md](SUPERTRADER_13_METHODS_EVIDENCE.md)
- [SUPERTRADER_2_BACKTEST_READINESS.md](SUPERTRADER_2_BACKTEST_READINESS.md)
- [SUPERTRADER_2_COMPLETE_TRADING_SYSTEMS_REPORT.md](SUPERTRADER_2_COMPLETE_TRADING_SYSTEMS_REPORT.md)
- [SUPERTRADER_2_DATA_GAPS.md](SUPERTRADER_2_DATA_GAPS.md)
- [SUPERTRADER_2_INDUSTRY_GROUP_DECISIONS.md](SUPERTRADER_2_INDUSTRY_GROUP_DECISIONS.md)
- [SUPERTRADER_2_PIT_INDUSTRY_GROUPS_CONTRACT.md](SUPERTRADER_2_PIT_INDUSTRY_GROUPS_CONTRACT.md)
- [SUPERTRADER_2_STRATEGY_COMPLETION_MATRIX.md](SUPERTRADER_2_STRATEGY_COMPLETION_MATRIX.md)
- [SUPERTRADER_3_MINERVINI_COMPLETION.md](archiv/SUPERTRADER_3_MINERVINI_COMPLETION.md)
- [SUPERTRADER_3_MOMENTUM_AND_DATA_FRONTIER.md](archiv/SUPERTRADER_3_MOMENTUM_AND_DATA_FRONTIER.md)
- [SUPERTRADER_3_STRATEGY_READINESS.md](archiv/SUPERTRADER_3_STRATEGY_READINESS.md)
- [SUPERTRADER_3_TURTLE_CORRELATION_RESEARCH.md](archiv/SUPERTRADER_3_TURTLE_CORRELATION_RESEARCH.md)
- [SUPERTRADER_3_WEINSTEIN_INDUSTRY_STRENGTH.md](SUPERTRADER_3_WEINSTEIN_INDUSTRY_STRENGTH.md)
- [SUPERTRADER_4_MINERVINI_LIFECYCLE_MATRIX.md](SUPERTRADER_4_MINERVINI_LIFECYCLE_MATRIX.md)
- [SUPERTRADER_4_POWER_PLAY_MISSING_LOW_FIX.md](archiv/SUPERTRADER_4_POWER_PLAY_MISSING_LOW_FIX.md)
- [SUPERTRADER_5_LIFECYCLE_MATRIX.md](SUPERTRADER_5_LIFECYCLE_MATRIX.md)
- [SUPERTRADER_6_PAPER_VALIDATION_PROTOCOL_2027.md](SUPERTRADER_6_PAPER_VALIDATION_PROTOCOL_2027.md)
- [SUPERTRADER_6_READINESS_MATRIX.md](SUPERTRADER_6_READINESS_MATRIX.md)
- [SUPERTRADER_6_V4D1_CONTAINMENT.md](SUPERTRADER_6_V4D1_CONTAINMENT.md)
- [SUPERTRADER_6_VALIDATION_AND_HOLDOUT.md](SUPERTRADER_6_VALIDATION_AND_HOLDOUT.md)
- [SUPERTRADER_7_COMPLETION_MATRIX.md](SUPERTRADER_7_COMPLETION_MATRIX.md)
- [SUPERTRADER_7_EDGAR_CA_CHECK.md](SUPERTRADER_7_EDGAR_CA_CHECK.md)
- [SUPERTRADER_7_EDGAR_EXHIBITS_1_4_2.md](SUPERTRADER_7_EDGAR_EXHIBITS_1_4_2.md)
- [SUPERTRADER_7_EPPS_SAMPLE_E7_6.md](SUPERTRADER_7_EPPS_SAMPLE_E7_6.md)
- [SUPERTRADER_7_EXECUTION_AND_STRATEGIES.md](SUPERTRADER_7_EXECUTION_AND_STRATEGIES.md)
- [SUPERTRADER_7_EXECUTION_VALIDATION.md](SUPERTRADER_7_EXECUTION_VALIDATION.md)
- [SUPERTRADER_7_MINERVINI_EXIT_VARIANTS.md](SUPERTRADER_7_MINERVINI_EXIT_VARIANTS.md)
- [SUPERTRADER_7_MINERVINI_FINDINGS_CLASSIFICATION.md](SUPERTRADER_7_MINERVINI_FINDINGS_CLASSIFICATION.md)
- [SUPERTRADER_7_MINERVINI_MECHANICAL_1_4.md](SUPERTRADER_7_MINERVINI_MECHANICAL_1_4.md)
- [SUPERTRADER_7_MINERVINI_SOURCE_INVENTORY.md](SUPERTRADER_7_MINERVINI_SOURCE_INVENTORY.md)
- [SUPERTRADER_7_OPTIMISTIC_FIXES.md](SUPERTRADER_7_OPTIMISTIC_FIXES.md)
- [SUPERTRADER_7_OWNER_DECISIONS_E7.md](SUPERTRADER_7_OWNER_DECISIONS_E7.md)
- [SUPERTRADER_7_PRODUCT_INTEGRATION_CONTRACT.md](SUPERTRADER_7_PRODUCT_INTEGRATION_CONTRACT.md)
- [SUPERTRADER_7_TIINGO_SPLITS_PROBE.md](SUPERTRADER_7_TIINGO_SPLITS_PROBE.md)
- [SUPERTRADER_7_V4D1_RESOLUTION.md](SUPERTRADER_7_V4D1_RESOLUTION.md)
- [SUPERTRADER_8_CHART_STRUCTURE.md](SUPERTRADER_8_CHART_STRUCTURE.md)
- [SUPERTRADER_8_DAILY_RUN.md](archiv/SUPERTRADER_8_DAILY_RUN.md)
- [SUPERTRADER_8_FIRST_RELEASE.md](SUPERTRADER_8_FIRST_RELEASE.md)
- [SUPERTRADER_8_INTEGRATION_BLOCKER_V2_V3.md](SUPERTRADER_8_INTEGRATION_BLOCKER_V2_V3.md)
- [SUPERTRADER_8_PRICE_PARITY_V4.md](SUPERTRADER_8_PRICE_PARITY_V4.md)
- [SUPERTRADER_8_PRODUCT_INTEGRATION.md](SUPERTRADER_8_PRODUCT_INTEGRATION.md)
- [SUPERTRADER_9_CERTIFICATION_PREP_ALL13.md](SUPERTRADER_9_CERTIFICATION_PREP_ALL13.md)
- [SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md](SUPERTRADER_9_CERTIFICATION_PREP_TOP5.md)
- [SUPERTRADER_9_CERTIFICATION_READINESS.md](SUPERTRADER_9_CERTIFICATION_READINESS.md)
- [SUPERTRADER_9_DAILY_OPERATIONS.md](SUPERTRADER_9_DAILY_OPERATIONS.md)
- [SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md](SUPERTRADER_9_HISTORICAL_BACKTEST_INFRASTRUCTURE.md)
- [SUPERTRADER_9_OWNER_APPROVALS.md](archiv/SUPERTRADER_9_OWNER_APPROVALS.md)
- [SUPERTRADER_9_QUANT_UEBERGABE_20261030.md](archiv/SUPERTRADER_9_QUANT_UEBERGABE_20261030.md)
- [SUPERTRADER_9_V13_DELISTED_REUSE.md](SUPERTRADER_9_V13_DELISTED_REUSE.md)
- [SUPERTRADER_9_V1_STATUS_20261030.md](archiv/SUPERTRADER_9_V1_STATUS_20261030.md)
- [SUPERTRADER_ARCHITECTURE.md](archiv/SUPERTRADER_ARCHITECTURE.md)
- [SUPERTRADER_ATR_WILDER.md](SUPERTRADER_ATR_WILDER.md)
- [SUPERTRADER_AUDIT_R13.md](SUPERTRADER_AUDIT_R13.md)
- [SUPERTRADER_BACKTEST_DATA_FEASIBILITY.md](SUPERTRADER_BACKTEST_DATA_FEASIBILITY.md)
- [SUPERTRADER_BACKTEST_FOUNDATION_REPAIR.md](archiv/SUPERTRADER_BACKTEST_FOUNDATION_REPAIR.md)
- [SUPERTRADER_DEAD_REF_PRUNE.md](archiv/SUPERTRADER_DEAD_REF_PRUNE.md)
- [SUPERTRADER_DURABLE_RESEARCH_SNAPSHOTS.md](SUPERTRADER_DURABLE_RESEARCH_SNAPSHOTS.md)
- [SUPERTRADER_ENTRY_EXIT_RULES.md](SUPERTRADER_ENTRY_EXIT_RULES.md)
- [SUPERTRADER_EUROPE_READINESS.md](archiv/SUPERTRADER_EUROPE_READINESS.md)
- [SUPERTRADER_HOUSE_STRATEGY.md](archiv/SUPERTRADER_HOUSE_STRATEGY.md)
- [SUPERTRADER_INDEPENDENT_AUDIT_R14.md](SUPERTRADER_INDEPENDENT_AUDIT_R14.md)
- [SUPERTRADER_KK_EP_PS_CHART_FIRST.md](SUPERTRADER_KK_EP_PS_CHART_FIRST.md)
- [SUPERTRADER_METHOD_FIDELITY.md](SUPERTRADER_METHOD_FIDELITY.md)
- [SUPERTRADER_MIGRATION_PHASE1.md](SUPERTRADER_MIGRATION_PHASE1.md)
- [SUPERTRADER_PAPER_2027_ACTIVATION.md](SUPERTRADER_PAPER_2027_ACTIVATION.md)
- [SUPERTRADER_PAPER_2027_FORWARD_PATH.md](SUPERTRADER_PAPER_2027_FORWARD_PATH.md)
- [SUPERTRADER_PILOT_AUDIT.md](archiv/SUPERTRADER_PILOT_AUDIT.md)
- [SUPERTRADER_PRODUCT_MATRIX.md](archiv/SUPERTRADER_PRODUCT_MATRIX.md)
- [SUPERTRADER_PRODUCT_READINESS.md](archiv/SUPERTRADER_PRODUCT_READINESS.md)
- [SUPERTRADER_R15_CANONICAL_RECONSTRUCTION.md](SUPERTRADER_R15_CANONICAL_RECONSTRUCTION.md)
- [SUPERTRADER_SF_DARVAS.md](archiv/SUPERTRADER_SF_DARVAS.md)
- [SUPERTRADER_SF_HOLY_GRAIL.md](archiv/SUPERTRADER_SF_HOLY_GRAIL.md)
- [SUPERTRADER_SF_KULLAMAGI.md](archiv/SUPERTRADER_SF_KULLAMAGI.md)
- [SUPERTRADER_SF_MINERVINI.md](archiv/SUPERTRADER_SF_MINERVINI.md)
- [SUPERTRADER_SF_POCKET_PIVOT_BGU.md](archiv/SUPERTRADER_SF_POCKET_PIVOT_BGU.md)
- [SUPERTRADER_SF_TURTLE.md](archiv/SUPERTRADER_SF_TURTLE.md)
- [SUPERTRADER_SF_WEINSTEIN.md](archiv/SUPERTRADER_SF_WEINSTEIN.md)
- [SUPERTRADER_SOURCE_FAITHFUL_CONTRACTS.md](archiv/SUPERTRADER_SOURCE_FAITHFUL_CONTRACTS.md)
- [SUPERTRADER_SOURCE_FAITHFUL_IMPLEMENTATION_REPORT.md](SUPERTRADER_SOURCE_FAITHFUL_IMPLEMENTATION_REPORT.md)
- [SUPERTRADER_SOURCE_TO_CODE_TRACEABILITY.md](SUPERTRADER_SOURCE_TO_CODE_TRACEABILITY.md)
- [SUPERTRADER_STRATEGY_BACKTEST_READINESS.md](SUPERTRADER_STRATEGY_BACKTEST_READINESS.md)
- [SUPERTRADER_STRATEGY_COVERAGE_MATRIX.md](SUPERTRADER_STRATEGY_COVERAGE_MATRIX.md)
- [SUPERTRADER_TECHNICAL_STAND.md](archiv/SUPERTRADER_TECHNICAL_STAND.md)
- [SUPERTRADER_VALIDATION_DATA_PATH.md](SUPERTRADER_VALIDATION_DATA_PATH.md)
- [SUPERTRADER_VALIDATION_INTERNAL.md](SUPERTRADER_VALIDATION_INTERNAL.md)
- [neustart/B-supertrader.md](archiv/neustart/B-supertrader.md)
- [research/supertrader/C08-TREUE.md](research/supertrader/C08-TREUE.md)
- [research/supertrader/E5-C08-TREUE-CODEX.md](archiv/research/supertrader/E5-C08-TREUE-CODEX.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [SUPERTRADER_3_STRATEGY_ADVANCEMENT_REPORT.md](archiv/SUPERTRADER_3_STRATEGY_ADVANCEMENT_REPORT.md)
- [SUPERTRADER_4_MINERVINI_TRADE_LIFECYCLE_REPORT.md](SUPERTRADER_4_MINERVINI_TRADE_LIFECYCLE_REPORT.md)
- [SUPERTRADER_5_FULL_STRATEGY_ADVANCEMENT_REPORT.md](SUPERTRADER_5_FULL_STRATEGY_ADVANCEMENT_REPORT.md)
- [SUPERTRADER_6_STRATEGY_COMPLETION_CERTIFICATION_REPORT.md](archiv/2026/SUPERTRADER_6_STRATEGY_COMPLETION_CERTIFICATION_REPORT.md)
- [SUPERTRADER_7_FULL_COMPLETION_REPORT.md](SUPERTRADER_7_FULL_COMPLETION_REPORT.md)
- [SUPERTRADER_7_INTEGRATION_ABSCHLUSS.md](archiv/2026/SUPERTRADER_7_INTEGRATION_ABSCHLUSS.md)
- [SUPERTRADER_8_ACTIVATION_READINESS.md](SUPERTRADER_8_ACTIVATION_READINESS.md)
- [SUPERTRADER_8_INTEGRATION_STATUS.md](archiv/2026/SUPERTRADER_8_INTEGRATION_STATUS.md)

### Backend-Ergänzungen 15.11.2026 (Master-Auftrag, Pakete 1/2/4)

Der Evidenzerzeuger berücksichtigt jetzt die bereits gerechneten historischen Läufe des bestehenden Methodenkatalogs sowie den tatsächlich eingeschalteten Paper-Schalter (#1354). Die eingefrorenen CC-Belege werden dadurch nicht nachträglich aufgewertet. Alte Aktivierungsfragen sind als historische Planstände zu lesen. Ein lesender JSONL-Adapter in `scripts/core/lib.mjs` bereitet die Core-Erfassung vor; Registry-Aktivierung, Paper-Schalter und Zeitpläne bleiben unverändert. F1–F3 benötigen weiterhin den privaten Forward-Namensraum; sie werden durch lokale Tests nicht behauptet. Am 15.11. ergibt der vorhandene Guard `BEFORE_WINDOW_START`, alle vier Engine-/Varianten-Pins sind gleich.

`st9-hist-execution.mjs#checkTurtleEntries` ergänzt die bislang fehlende unabhängige Nachrechnung von BUY-Preisen: vergangene 20/55-Bar-Hochs, splitbereinigter Tick, Gap-Ausführung und 0,5-N-Aufstockungen aus eigenem vorherigem Wilder-N. Nur optionales lesendes Diagnosewerkzeug, kein neues Gate und keine Änderung registrierter Audit-Ausgaben. Gegenproben mit verschobenen Entry-/Add-Preisen und Split-Skalierung bestehen. S1-Hypothesenfilter, Portfolioauswahl, Positionsgröße und Intrabar-Reihenfolge sind dadurch nicht unabhängig bewiesen. Die versiegelten historischen Renditen wurden nicht erneut gerechnet oder geöffnet.

**Browser-QA und Supertrader-Kandidaten-Shards (Steuerung 26.11.2026):** In `discover-frontend` und `vu2-browser-qa` ist ein 404 auf `/supertrader/data/sf-candidates/ticker/<SHARD>.json` nur dann kein Befund, wenn `<SHARD>` nicht in `supertrader/data/sf-candidates/summary.json` → `tickerShards` steht (`scripts/discover/qa-toleranz.mjs`); steht er dort und fehlt, bleibt es ein Fehler.

**Browser-QA und Datenarten vor dem ersten Lauf (Steuerung 06.12.2026):** Ein 404 unter einem Präfix einer Datenart, die `core/registry/data-branch.json` als `BRANCH_ONLY` mit `pendingFirstRun` führt (z. B. `quant/data/market/short/`, `news/marktbriefing/`), ist in `discover-frontend` kein Befund (`scripts/discover/qa-toleranz.mjs#istErlaubterDatenzweig404`, Test QT-5..7); jeder andere 404 bleibt einer, und mit dem ersten Lauf entfällt `pendingFirstRun` und damit die Toleranz.
