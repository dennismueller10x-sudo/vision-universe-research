# VISION UNIVERSE® DISCOVER — Architektur

> **Einstieg Discover.** Aktuelle Arbeitsregeln: [CLAUDE.md](../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](README.md).


> **Aktuelle Architekturdefinition (Stand 24.09.2026, nach der Discover-Konsolidierung):**
>
> | | |
> |---|---|
> | CANONICAL_PRODUCT | Vision Universe Discover („Discover“, ohne Versionsnummer) |
> | CANONICAL_ROUTE | `/discover/` |
> | LEGACY_ROUTE | `/discover-v2/` — nur Weiterleitung auf `/discover/`, Hash-Deep-Links bleiben erhalten |
> | CANONICAL_FRONTEND | `discover/index.html`, `discover/app.js`, `home.js`, `detail.js`, `themes.js` (+ CSS); Browser-Namespace `VUDiscover` (Ansichten unter `VUDiscover.Views`) |
> | SHARED_MODULES | `discover/ui/*`, `discover/engines/*`, `discover/discover.css` |
> | DATA_SOURCE | gemeinsamer VU Data Core (Company Master, Market Data, SEC/Fundamentals, FX, Realtime/Freshness) über `discover/data/**` |
>
> Die Abschnitte unten beschreiben den Aufbau seit Modul `discover-1.0.0` und sind
> historisch gewachsen; wo sie `discover/app.js` als Router nennen, gilt heute der
> Router des kanonischen Frontends. Konsolidierung: `VU_DISCOVER_CONSOLIDATION.md`,
> Namensbereinigung: `VU_DISCOVER_NAMESPACE_CLEANUP.md`.

> **Owner-Entscheidung 11.11.2026 (Aktienkopf):** Die Tagesbewegung im Aktienkopf ist bei Plus neongrün und bei Minus rot (`#c4281c`); das ersetzt „Minus schwarz“ (Entscheidung 7 vom 08.11.2026). Geprüft von `scripts/discover/browser-qa-stockhead.mjs`.

> **App-Konzept 2 (Owner-Freigabe 14.11.2026), gemeinsamer Aktienkopf:** „Schlusskurs · Datum“ (und der Euro-Wert) steht klein unter der Tagesbewegung neben dem Kurs und kostet keine eigene Zeile mehr; die Logo-Kachel ist 48 px groß mit schmalem Rand (`assets/stock-navigator.css`, gilt für alle Welten). Die Farbe der Minus-Pille bleibt rot nach der Entscheidung vom 06./11.11.2026; der Prototyp zeigt sie weiß, das ist eine offene Owner-Frage.
>
> **Owner 21.11.2026, Discover-Startseite:** Die Seite endet mit dem Swipe-Kasten (ohne „Weiter: Quant“, „Daten & Hinweise“ und Hinweissatz; Satz und Links stehen im Menü „Rechtliches & Infos“, `#/daten` bleibt erreichbar), ohne doppelten Leerraum über dem Dock. Reiter im Inhalt: Start · Swipen · Themen · Reihen · Märkte („Swipen“ öffnet `#/swipen`). „Alle N Reihen“ als wischbare Kacheln in zwei Zeilen (Art, Trefferzahl; Rangreihen ohne Zahl). Drei weitere Schienen: Seit Monaten im Aufwind, Gewinne beschleunigen, Stabile Aufwärtstrends (`HOME_PLAN`, höchstens 16). Die Aktie des Tages zeigt den Tagesverlauf (5-Minuten-Snapshot aus `discover/ui/live-hub.js`) mit Veränderung zum Vortagesschluss; ohne Snapshot die Tagesschlüsse über 12 Monate, die Beschriftung nennt den Zeitraum. Das Herz lässt sich angemeldet sofort wieder leeren (`assets/watchlist-button.js#couple`, Klick gilt bis zur Antwort des Kontos).
>
> **Owner 22.11.2026, Menü im Kopf (ganze App):** Keine Reiterzeile mehr, weder im Rahmen noch im Inhalt der Modul-Startseiten. Der Knopf oben links zeigt Modul und Bereich (z. B. „Discover · Themen“) und öffnet die Bereiche des Moduls (`assets/site-navigation.js#openAreas`, Einträge wie bisher aus `tabEntries`); der Rasterknopf im Kopf öffnet „Dein Universe“ wie der Universe-Knopf im Dock. Mit Dock entfallen Profil im Kopf und die Dachzeile „Vision Universe“ an der KI-Pille; der aktive Dock-Platz ist im Hellen schwarz statt dunkelgrün. Discover-Bereiche: Start · Swipen · Themen · Strategien · Suchen · Märkte · Watchlist · Alle Reihen. Vorlage: Prototyp „Navigation für alle Module“, Variante 2.

> **Owner 06.12.2026, Themenzugehörigkeit nach Regel (alle 54 Themenwelten, alle Bereiche):** Ob eine Aktie zu einem Thema gehört, entscheidet nicht mehr allein die redaktionelle Liste, sondern `discover/engines/theme-membership.js` mit den Regeln in `discover/config/theme-rules.json`. Zwei Stufen: **Kern** = Aktie steht in der Liste (`themes.json#tickers`), trägt einen Branchencode des Themas (`kernSic`, vierstelliger SEC-SIC) oder nennt das Thema mindestens zweimal in der Geschäftsbeschreibung ihres SEC-Jahresberichts bei passender Branche (`begriffe`, `affinSic`); **erweitert** = das Thema steht in der Geschäftsbeschreibung, trägt das Geschäft aber nicht. `ausschluss` und `ohneSic` nehmen Fehlgriffe aus. Eingaben: SIC-Taxonomie (`quant/data/product/sic-peer-taxonomy-v1.json`) und `company-intelligence/config/company-profiles.json` (Lader `scripts/discover/theme-membership-input.mjs`, derselbe für Erzeuger und Nachrechnung). Ergebnis ist ein Feld je Aktie: `stock.themes[]` mit `tier`. Die Themenreihe zeigt die 50 stärksten Aktien des Kerns (vorher 30), `coverage.matched` und `themeMembers {kern, erweitert}` zählen alle; die Themenseite nennt beide Zahlen und verlinkt „Alle im Screener“. Der Screener liest dasselbe Feld über die Spalten `th` (Kern) und `thx` (Kern und erweiterter Kreis), Kriterien `theme` und `themeWide`. Die Aktienseite zeigt Kern-Themen zuerst; der Fundamental-Vergleich und „Mehr aus …“ nutzen nur Kern-Themen. Wer `company-profiles.json` ändert, baut Discover im selben PR mit dem Erzeuger neu (die Discover-CI läuft auf diesem Pfad). Die Zuordnung ist eine Einordnung, keine Kennzahl und keine Aussage über die Aktie. Lesart: Regel und Schwellen hat Claude nach der dokumentierten Empfehlung gesetzt; neue Fehlgriffe kommen in `ausschluss`.
>
> **Owner 06.12.2026, Überblick in Sätzen (Startseite):** Jede Karte der Reihen auf der Startseite (`reihen.js#poster`, `o.proto`) trägt einen Satz aus dem Klartext der Karte (`plain.story` · `plain.zusatz`) und ist dafür breiter (`.dp-poster--s`, 268 px, ab 900 px 300 px): Logo und Name oben, Satz, darunter Zahl mit Zeitraum und Verlauf. Die Leiste bleibt zum Wischen von links nach rechts. Karten ohne Klartext („Weiter ansehen“) bleiben schmal.
>
> **Konzeptstudie „Discover 2027“ (05.12.2026, Fassung 2, Entwurf, nicht im Menü):** `/discover/konzept/` (`discover/konzept/`, `noindex`) lädt die bestehende Discover-Startseite unverändert (`index.html` holt `/discover/index.html`) und ergänzt sie über `einbau.js`/`einbau.css` um die Module (Owner 05.12.2026: Aussehen und Hero bleiben, die Module kommen in das bestehende Design): Kachel „Deine Tagesrunde“ und „Neu in den Reihen“ unter „Top 10 heute“, Beweis-Zahl je Karte, „?“ je Reihe (Regel, Forschung, Grenze), Kachel „Bilanz dieser Reihe“ am Reihenende (ohne Zahlen), Schnell-Check mit Weiter/Zurück in der bestehenden Aktien-Vorschau (`assets/vu-stock-sheet.js` bleibt unberührt) und „Meine Bilanz“ vor „Aktien swipen“ (nur im Browser gespeichert). „Mein Filter“ und die Profi-Tabelle entfallen auf der Startseite. `text.html` enthält Befund, Marktvergleich, Maßnahmen F1–F10 und B1–B9, Etappen und die offenen Owner-Entscheidungen. Die Studie rechnet kein Fachmodell; die Stufen im Schnell-Check sind eine Lesehilfe, die Bilanz je Reihe steht ohne Zahlen da, bis es den Bilanz-Lauf gibt (B2, öffentliche Anzeige braucht Owner-Freigabe). Die Bildsprache-Versuche („Apple TV“) hat der Owner am 06.12.2026 verworfen; die Studie zeigt weiter nur die Module aus `einbau.js`.

> **App-Konzept 2 (Owner-Freigabe 14.11.2026), Discover, nur Darstellung:** Startseite: Datumszeile neben der Überschrift, Billboard bis an den Bildschirmrand mit dem Chart oben, „Markt heute“ mit Stufen-Skala. Aktienseite: Kurs, Tagesbewegung und „Schluss … ≈ €“ in einem Block, Chart bis an den Rand und 184–236 px hoch, die Story als drei Kacheln mit Grafik (Tipp öffnet das Kapitel), Platz je Reihe als Balken. Thema, Strategien und „Alle Reihen“ zeigen Anteile als Ring bzw. Balken; Welten und Strategien enden mit der „Weiter“-Karte (`VUUI.next`). Die Kapitel bleiben native `<details>`, zugeklappt und mit Gerätegedächtnis (Entscheidung 6 vom 08.11.2026); Kopf mit Frage, Suche und Genre-Chips bleibt (PR 1). Nicht gebaut, weil es dafür keine Daten gibt: Tagesrunde, Serie, Punkte, Quiz, Entdecker-Pass, „von 7 Modulen“ je Aktie.

Stand: 2026-09-11 · Modul `discover-1.0.0` · Methodik `discover-v1.0.0` ·
Contract `discover-contract-1.0.0`

> **Stand 13.09.2026 (Zweig `claude/vision-universe-discover-v3`):** Universum,
> Universumsquelle seit 13.09.2026: der Company Master (`VU_DISCOVER_COMPANY_MASTER_INTEGRATION.md`). Live-Schicht und Intraday-Charts sind in `VU_DISCOVER_FULL_UNIVERSE_LIVE.md`
> beschrieben — kanonische Universumsquelle (`scripts/market/universe-source.mjs`),
> Trading Session Resolver, Intraday-Snapshots, Live-Hub. Die Golden-Five-/
> GATE_500-Grenze ist keine Produktgrenze mehr.

## 1. Was Discover ist

Die visuelle Entdeckungsschicht von Vision Universe. Statt eines Screener-
Formulars zeigt `/discover/` horizontale Reihen von Karten: neue
52-Wochen-Hochs, Marktfuehrer, Momentum, Ausbrueche, relative Staerke,
intakte Trends und Sektorfuehrer. Ein Klick fuehrt auf eine Detailseite mit
Chart, technischen Ueberlagerungen und der Herleitung jedes Scores.

## 2. Abgrenzung: EXTEND, DO NOT MODIFY

Discover liegt vollstaendig in `discover/` und `scripts/discover/` und
schreibt ausschliesslich nach `discover/data/**`.

**Wiederverwendet (gelesen, nicht veraendert):**

| Baustein | Datei | Rolle in Discover |
|---|---|---|
| Faktorenengine | `quant/engines/market-factors.js` | Alle Kennzahlen beider Universen — eine Definition, nicht zwei |
| Anzeigerichtlinie | `quant/engines/display-policy.js` | Entscheidet je Titel, ob eine Kursreihe ausgeliefert werden darf |
| Feature-Gates | `quant/config/feature-gates.json` | Intraday/Realtime bleiben aus, solange die Gates aus sind |
| Freigabe-Allowlist | `quant/config/development-preview.json` | Die fuenf Titel mit Kursanzeige |
| Chart-Engine | `quant/ui/technical-chart.js`, `quant/ui/charts.js` | Der grosse Chart und alle Panels |
| Zeitraumlogik | `quant/engines/chart-ranges.js` | 1D/5D sind ohne Intraday-Freigabe abgeblendet, nicht erfunden |
| Sitzungskalender | `quant/engines/realtime/market-hours.js` | MARKET OPEN / PRE-MARKET / AFTER HOURS / CLOSED |
| Technical Intelligence | `quant/data/technical/instruments/*.json` | Bars, S/R-Zonen, Fibonacci, Elliott-Befund |
| Produktschicht | `quant/ui/shell.js`, `quant/ui/quant.css` | DOM-Hilfen, Laden, Design-Tokens |
| Marktdaten | `quant/data/market/**`, `quant/data/securities.json` | Universen und Faktoren |
| Modelluniversum | `quant/engines/mock-generator.js`, `mock-provider.js` | Synthetische Kursreihen |

**Veraendert:** ausschliesslich `assets/site-navigation.js`, in zwei
Schritten und beide Male ausdruecklich beauftragt:

1. Der Menueeintrag `Discover`. Ohne ihn waere das Modul nur ueber die
   direkte URL erreichbar; die Datei ist laut `scripts/NAVIGATION.md`
   genau der vorgesehene Ort dafuer.
2. Ein isolierter Theme-Zustand: `THEMES.light` (unveraenderte Werte,
   Standard fuer jede Seite) und `THEMES.dark`, das ausschliesslich greift,
   wenn `theme="dark"` am Element steht — gesetzt wird das an einer
   einzigen Stelle, in `discover/index.html`. Geaendert wurden nur
   Farbwerte; Menue, Links, Markup und Logik sind fuer alle Seiten
   identisch geblieben. Nachgewiesen von
   `discover/tests/navigation-theme.test.mjs` (Quelle) und der Browser-QA
   (fuenf fremde Seiten im Browser).

Sonst keine bestehende Datei.

## 3. Zwei Universen, getrennt gerechnet

| | `US_REAL` | `VU_MODEL` |
|---|---|---|
| Titel | 498 reale US-Werte | 482 synthetische Titel |
| Quelle | Tiingo-Faktoren (`factors-GATE_500.json`) | Mock-Generator (Seed) |
| Kurse | **nicht ausgeliefert** (Redistribution) — ausser AAPL, MSFT, NVDA, JPM, XOM | vollstaendig |
| Sparkline | nur die fuenf freigegebenen Titel | alle |
| Chart | Golden Five aus dem Technical-Bundle | 2 Jahre taeglich + 10 Jahre woechentlich |
| Sektor | 100 kuratiert, 398 ohne Zuordnung | alle |

Ranglisten, Perzentile und Scores werden **ausschliesslich innerhalb eines
Universums** gerechnet. Ein "Top 3 %" aus einem halb erfundenen Universum
waere eine Falschaussage.

## 3a. Europa (Stand 08.11.2026)

449 europäische Aktien (319 aus Deutschland) aus `discover/data/europe/` (Erzeuger `scripts/marketstack/europe-discover-publication.mjs`, Tagesschlusskurse unbereinigt, Lücken bleiben offen). Quant, Technical und Supertrader bleiben für Europa gesperrt, bis die Kurse lückenlos sind.

- **Discover:** Suche, Aktienseite (`#/s/EUROPE/<securityId>`) und Watchlist. Seit 08.11. auch ohne Suche erreichbar: Chip „Europa“ hinter „Indizes“ und Startseiten-Slot `kind: "europe"` (`discover/engines/reihen.js#HOME_PLAN`, reine Verweise ohne Datenladen) auf `#/c/EUROPE/de` (Emittentenland DE) und `#/c/EUROPE/all`. Karten zeigen Kürzel · Börse, Kurs in Euro (ab 20.12.2026, siehe „Europa in Euro“) mit Stand und dezent „Kursreihe mit Lücken“ (mehrere Segmente; nie verbunden oder geschätzt). Reihenfolge der Liste: DAX, dann CAC 40/AEX/SMI/FTSE MIB, MDAX, TecDAX, SDAX, dann Katalog (nur Sortierung).
- **Aktienseite wie US (Owner 19.12.2026, „genauso wie NVIDIA, in jedem Bereich“):** `discover/engines/europe-detail.js` ergänzt die Europa-Projektion im Browser um die Felder der US-Aktiendatei (Kennzahlen, `high52w`, Klartext/Zeitachse/Jahresspanne aus `klartext.js` und `high52w.js`, Verlaufspfad, Indizes aus dem Katalog ohne Gewicht) und liest, wenn vorhanden, `discover/data/europe/fundamentals/<securityId>.json` (Form wie US: `fundamentals`, `hook`, `geschaeftszahlen`). Damit zeichnet `overview.js` dieselbe Titelseite (Story, Kapitel, Kopf C04 in Euro, Zeitraum 1J, Hoch/Tief-Pillen); Abschnitte ohne Daten fallen weg, statt einen grauen Platzhalter zu zeigen. Statt „Mehr wie“/„Gleiches Thema“ (für Europa noch ohne Ähnlichkeit und Themen) steht „Ebenfalls im <Index>“. Quant-/Technik-Hinweis und ESEF-Basiszahlen stehen in „Alle Kennzahlen“. **Regel:** Rendite 1/3/6/12 Monate = letzter Schluss gegen den echten Schluss einen Kalendermonat usw. zurück, bei Datenlücke der nächste innerhalb von 7 Kalendertagen; Jahreshoch/-tief = höchster/tiefster Schluss der letzten 365 Tage (Reihe deckt das Jahr, mindestens 100 Schlüsse). Über eine Lücke (mehr als 5 Tage ohne Schluss) wird gerechnet, solange der Kurs dort nicht um mehr als 25 % springt; sonst bleiben die betroffenen Werte leer. Diese Kalenderregel gilt für die Aktienseite (wie der Chart „1 Jahr ab Kalendertag“); die Screener-Spalten behalten ihre strengere Börsentagsregel (unten).
- **Aufnahme der Indexmitglieder (Owner-Entscheidung 19.12.2026):** Jedes Mitglied von DAX, MDAX, SDAX und TecDAX gehört ins Europa-Universum; das Universum darf über 449 wachsen. Mitgliederliste `providers/marketstack/europe-index-members.json` (Stand und Quelle je Index, ISIN je Aktiengattung, Xetra-Zeile aus der offiziellen Instrumentenliste der Deutschen Börse, Emittent aus GLEIF über die ISIN; wo GLEIF die ISIN nicht zuordnet, über die geprüfte LEI mit Namensabgleich, Basis `GLEIF_LEI_RECORD_NAME_REVIEWED`), erzeugt von `scripts/marketstack/europe-index-members.mjs`. Der Erzeuger `europe-discover-publication.mjs admission` (Workflow `europe-discover-refresh.yml`, Modus `admission`, nur manuell, Kreditdeckel `max_credits`) lädt je fehlendem Mitglied die Xetra-Tageshistorie und hängt nur an, was das unveränderte Aufnahmetor besteht; jede andere ISIN steht mit Grund in `manifest.admission.rejected`. **Regel:** Ein Mitglied eines deutschen Index, das auf Xetra (XETR) als aktive Stammaktie (CS) gehandelt wird, gilt als plausible Heimatnotierung (`GERMAN_INDEX_MEMBER_LISTED_ON_XETRA`), auch bei ausländischem Emittentenland (z. B. Qiagen NL, Kontron AT, Shelly BG); dafür kamen BG, HR, CY, MT, RO, SK, SI und LI zur Länderliste des Tors. `manifest.universe` führt die geprüfte Basis (449) und jede Aufnahme mit Datum; die Größe des Universums ist `manifest.securityCount`.
- **Fiscal als Preisquelle der letzten Wahl für deutsche Indexmitglieder (Owner 20.12.2026):** Liefert Marketstack die Xetra-Linie eines DAX-, MDAX-, SDAX- oder TecDAX-Mitglieds nicht (HTTP 422 in der jüngsten Aufnahme), wird es einmalig mit der Fiscal.ai-Historie derselben Xetra-Linie aufgenommen (`scripts/firecrawl/europe-fiscal-close-source.mjs`, Kennzeichnung `quoteBasis.kind: FISCAL_CLOSE`, Reihenbasis `FISCAL_ADJUSTED_CLOSE`, `provenance.closeOnly: true`, kein Hoch/Tief), danach nur wöchentlich im Lückenlauf `europe-close-fill.yml` aus dessen Monatsdeckel (300) aktualisiert (Freshness-Grenze 7 statt 3 Sitzungen, die Seite zeigt „Stand: Schluss TT.MM.JJJJ · wöchentlich aktualisiert“), bei jedem Aufnahme- und Refresh-Lauf bei Marketstack nachgefragt und sofort umgeschaltet, sobald Marketstack sie liefert; Nebenwerte nie über Fiscal.
- **Alle deutschen Xetra-Aktien (Owner-Wunsch 19.12.2026, „so viele deutsche Aktien wie möglich“):** Dieselbe Datei führt neben den Indexmitgliedern (`scope: INDEX`) jede weitere aktive Xetra-Stammaktienzeile (CS, Status aktiv, Abwicklung EUR) eines deutschen Emittenten (`scope: GERMAN_XETRA_EQUITY`, `counts.germanEquities`). **Regel `GERMAN_ISSUER_LISTED_ON_XETRA`:** deutsch ist ein Emittent, den GLEIF mit Rechtsordnung **oder** Hauptsitz DE führt (z. B. EDAG CH/DE, ad pepper NL/DE über geprüfte LEI); Nebenzeilen derselben Aktie (junge Aktien `JGE`, zum Verkauf eingereichte `Z.VK.`/`VERK.`, `KONV.`, `N.NA`) sind keine eigenen Wertpapiere und stehen mit Grund in `excluded`; Vorzugs- und Stammaktie desselben Emittenten sind zwei Wertpapiere. Die Obergrenze ist damit die amtliche Liste selbst: am 21.12.2026 rund 400 deutsche Aktien auf Xetra, nicht ~700 (die frühere Zahl von ~704 XETR-Kandidaten bei Marketstack enthielt ausländische Emittenten). **Handelsdichte (Lesart 19.12.2026):** Für den breiten Umfang verlangt die Aufnahme zusätzlich zum unveränderten Tor einen Schlusskurs an mindestens 90 % der letzten 20 XETR-Sitzungen und keine Lücke über 2 Sitzungen (`THIN_TRADING_CONTINUITY`; der erste Lauf mit 63 Sitzungen/95 % schloss zehn Titel wegen einer älteren, gemeinsamen Anbieterlücke von 12 Sitzungen aus, z. B. Nagarro, und wurde so korrigiert), damit ein selten gehandelter Titel im Tageslauf nicht über die Sitzungslücke 3 fällt und gegen die 5-%-Grenze der ganzen Veröffentlichung zählt. **Indexstand:** DAX/MDAX/SDAX kommen aus der Product Assignment Group der eigenen ISIN in der amtlichen Xetra-Instrumentenliste (Stand 21.12.2026, nach der Dezember-Überprüfung), geprüft gegen die STOXX-Mitteilung vom 03.12.2026 (jede genannte Aufnahme und Herausnahme muss stimmen, Zählung 40/50/70/30); TecDAX bleibt aus dem Eingang, weil die Mitteilung keine TecDAX-Änderung nennt (`indexReview` in der Datei). **Ausnahme Anlageklasse (Lesart 19.12.2026):** Hamborner REIT (DE000A3H2333) wird trotz Marketstack-Anlageklasse `ETF` aufgenommen, weil die amtliche Xetra-Zeile eine Stammaktie (CS) ist und GLEIF den Emittenten als allgemeine Einheit (`GENERAL`, kein `FUND`) führt; die Ausnahme gilt nur je ISIN aus `ASSET_TYPE_EXCEPTIONS` und nur für Indexmitglieder (`assetTypeBasis` am Identitätsbeleg). **HTTP 422:** Lehnt Marketstack ein Symbol ab, sucht die Aufnahme einmal über `/tickerslist` auf XETR nach einem anderen Symbol und nimmt es nur, wenn `/tickers/{symbol}` genau die ISIN des Kandidaten meldet. **Tageslauf:** `max_credits` stand ab 19.12.2026 auf 800 (seit 20.12.2026 1.000, siehe unten) (rund ein Credit je Titel und Sitzung, also ~12.000–13.000 der 100.000 Monats-Credits bei ~560 Titeln); wächst das Universum, steigt der Deckel mit (bis höchstens ~900 Titel). Aufnahme in Stapeln: Eingang `limit` (12 Credits je Kandidat im ungünstigsten Fall müssen in `max_credits` passen).
- **Europäische Leitindizes (Owner-Entscheidung 20.12.2026, „die großen deutschen und europäischen Indizes sollen gefüllt sein“, Kursquelle bleibt Marketstack):** Mitgliederliste `providers/marketstack/europe-blue-chip-members.json` (Erzeuger `scripts/marketstack/europe-blue-chip-members.mjs`; Zusammensetzung von EURO STOXX 50, CAC 40, AEX, BEL 20, IBEX 35, FTSE MIB, SMI, ATX, OMXS30, OMXC25, OMXH25, OBX, PSI, ISEQ 20 und FTSE 100 aus der Wikipedia-Indextabelle mit SHA-256 und Abrufzeit, gegengeprüft über Sollgröße, ISIN aus Tabelle, Katalog oder Marketstack-Metadaten und GLEIF-Emittent mit Namensabgleich; geprüfte LEIs für Umfirmierungen in `ISSUER_LEI_REVIEW`). Dieselbe Aufnahme (Modus `admission`, Scope `EUROPE_INDEX_MEMBER`, Regel `EUROPEAN_INDEX_MEMBER_ON_HOME_VENUE`) prüft die Bindung des Marketstack-Symbols im eigenen Lauf erneut (`/tickers/{symbol}`: gleiche MIC und ISIN; bei Anbietern ohne oder mit der ISIN vor einer Zusammenlegung dieselbe Anbieter-ISIN und derselbe Name wie in der Datei), lädt dann `/eod` ab 2010 und nimmt eine Aktie genau einmal auf (Handelsplatz des ISIN-Landes, sonst des GLEIF-Sitzlandes); Emittenten außerhalb Europas (z. B. Bermuda: Aegon, BW LPG, Hafnia) bleiben draußen, die britischen Kronbesitzungen JE, GG und IM kamen zur Länderliste des Tors. Indexkennzeichen (`indexes[]`) aller Katalogtitel folgen beiden Mitgliederdateien. **Pariser HTTP 422 (seit 03.11.2026, u. a. LVMH, Airbus, AXA):** Marketstack führt diese Titel unter `MC.XPAR` statt `MC.PA`; die Aufnahme stellt einen vom Tageslauf vorab ausgeschlossenen Titel auf das Symbol mit MIC um, wenn `/tickers` dieselbe ISIN und MIC meldet, und behält Identität, Ticker, Logo und Indexkennzeichen (`identityAdmission.symbolMigration`). Seit 21.12.2026 nur als Anhang (Lauf 50631193370 hatte mit der neuen Historie ab 2010 die geprüften Schlüsse ersetzt): abgefragt werden nur die letzten fünf eigenen veröffentlichten Sitzungen bis heute; deren Schlüsse müssen beim neuen Symbol auf 5 Basispunkte übereinstimmen (Entscheidung nach Empfehlung: eng genug, um eine andere Linie oder Währung auszuschließen, weit genug für Rundung des Anbieters), sonst wird die Umstellung mit Grund verworfen und nichts geschrieben; vor jeder Anfrage läuft die ganze Aufnahme offline mit simuliertem Anbieter gegen das Kontinuitätstor.
- **Neue Handelsplätze (20.12.2026):** **XLON** London notiert in Pence: `currency`/`quoteUnit` `GBX`, `quoteUnitScale {unit: GBX, currency: GBP, divisor: 100}` am Listing, Kalender mit britischen Bank Holidays samt Ersatztagen und Halbtagen 24./31.12. **XHEL** Nasdaq Helsinki in EUR mit finnischen Feiertagen (Loppiainen, Mittsommerabend, Unabhängigkeitstag). **XOSL** Oslo Børs in NOK mit Gründonnerstag, Pfingstmontag und 17. Mai. **XLIS** Euronext Lissabon in EUR mit dem Euronext-Kalender (Halbtage 24./31.12.). **XDUB** Euronext Dublin liefert Marketstack ohne Schlusskurse (`/eod` leer oder HTTP 422, Probe 20.12.2026), die ISEQ-20-Mitglieder stehen deshalb mit `MARKETSTACK_NO_EOD_FOR_EURONEXT_DUBLIN` in der Datei; Warschau (XWAR) führt Marketstack nicht. **Tageslauf:** `max_credits` 1.000 (Universum ~780, rund 17.000 Monats-Credits), harte Grenze 1.800 im Code; europäische Kandidaten kosten im ungünstigsten Fall 7 Credits (1 Bindungsprüfung, 6 Seiten).
- **Nutzungsrechte für Analysen (Owner-Entscheidung 20.12.2026, „Und natürlich, dass du Marketing und Fiskaldaten auch für die Quant-Technik, Elliott Supertrader und Co. verwenden, wieso auch nicht. Das ist ja nicht verboten.“; „Marketing“ meint Marketstack):** Marketstack-Tagesschlüsse und Fiscal-Daten dürfen in der eigenen App auch für abgeleitete Analysen genutzt werden (Quant, Technical, Elliott, Supertrader, Screener, Watchlist, Mein-Dashboard, Split- und Dividendenbereinigung). Registry `core/rights/derived-analytics.json`, Fiscal-Eintrag `core/rights/fiscal-display.json#derivedAnalytics` (Verbote der Lizenz bleiben: keine Rohdaten als Datensatz, keine systematische Speicherung über den Betrieb hinaus, kein KI-/ML-Training, keine Fiscal-Kurse im öffentlichen Repository). `core/rights/marketstack-display.json` bleibt byte-gleich, weil ihr SHA-256 im veröffentlichten Manifest gebunden ist (Vertragstest `core/tests/rights-derived-analytics.test.mjs`). Die Sperre von Quant, Technical und Supertrader für Europa hängt an der Lückenlosigkeit, nicht an den Rechten.
- **Splits und Dividenden (20.12.2026):** Der Lückenlauf (`scripts/firecrawl/europe-close-fill.mjs`) leitet aus derselben Fiscal-Antwort je abgerufenem Titel Kapitalmaßnahmen ab (`core/europe-price-adjustment.js`, 0 zusätzliche Credits): Das Verhältnis Marketstack/Fiscal an gemeinsamen echten Tagen ist stückweise konstant und springt an Ex-Tagen, die Marketstack nicht bereinigt hat. **Regel:** Schritt stabil über je 5 Messtage davor und danach (±0,4 %), Basis am aktuellen Ende ±3 %, Split nur bei einem üblichen Verhältnis p:q (ein Term ≤ 4, Toleranz 0,5 %) und wenn der Kurssprung der Reihe danach verschwindet, Dividende bis 20 % Rendite und höchstens eine je 15 Messtage, kein veröffentlichter Schluss zwischen letztem Messtag und Ex-Tag. Ergebnis steht als `corporateActions` (Datum, `splitFactor`, `divCash`) in den Reihen; die Schlusskurse bleiben byte-gleich. Angewendet wird nur über `quant/engines/return-series.js#splitFactors` (ADR-002) in `core/europe-market-data.js` nach allen Integritätsprüfungen (Chart, Kennzahlen, Karten; Beschriftung „split-bereinigt“) und im Screener-Erzeuger; Dividenden bleiben wie bei US in der splitbereinigten Reihe stehen und werden für eine spätere Gesamtrendite mitgeführt. Bericht des Laufs: Kurssprünge über Faktor 1,8 vor und nach der Bereinigung (Stand 20.12.2026 vor dem ersten Lauf mit Ableitung: 25 Reihen, u. a. AMI und SNG).
- **Vergleichsindex DAX (Owner 20.12.2026, „Vergleichsindex wäre der dax“):** Für alle europäischen Titel ist der DAX der Vergleichsindex, abgebildet über den ETF-Proxy iShares Core DAX UCITS ETF (EXS1, Xetra, thesaurierend; Indexstände selbst sind lizenziert). Erzeuger `scripts/marketstack/europe-benchmark.mjs` als Schritt im Tagesrefresh (1 Credit je Tag, erster Lauf bis 6 Seiten ab 2010), Ausgabe `discover/data/europe/benchmark/dax.json` mit Bindung `manifest.benchmark`. Geschrieben wird nur, wenn die Reihe nachweislich geliefert wird (Symbol EXS1.DE an XETR, ≥ 250 Schlüsse auf Xetra-Sitzungen, letzter Schluss ≤ 7 Tage alt); ein veränderter alter Schluss hält die Reihe an. Aktienseite: `europe-detail.js#benchmarkComparison` rechnet relative Stärke 1/3/6/12 Monate (Differenz der Log-Renditen wie die US-Engine) und Beta 1 Jahr (≥ 120 gemeinsame Tagesrenditen), keine Werte über einen ungeklärten Sprung; der Kurs-Satz im Überblick nennt „Gegenüber dem DAX … in 12 Monaten, Beta …“. US unverändert.
- **Regelkalender über die ganze Historie (20.12.2026):** Historische Schließungen als zeitlich begrenzte Regeln (`SCHLÜSSEL@VON-BIS`), belegt an den veröffentlichten Reihen (an keinem dieser Tage ein Schluss): Xetra 3. Oktober bis 2016 sowie 2018/2019, Pfingstmontag 2015/2016 und 2019–2021; Wiener Börse Christi Himmelfahrt, Fronleichnam, Allerheiligen und Mariä Empfängnis bis 2016, Dreikönig und 30.12. bei Silvester am Samstag bis 2018, Mariä Himmelfahrt bis 2019, Pfingstmontag bis 2017 und 2020–2022. Tage, an denen veröffentlichte Reihen einen Schluss tragen (Xetra 05.06.2017, 03.10.2017, 31.10.2017, 21.05.2018; Wien neun Feiertage 2017–2019, an denen 7 der 19 Wiener Reihen Schlusskurse haben), bleiben Sitzungen. Vertragstest `core/tests/europe-exchange-calendar-history.test.mjs`: kein veröffentlichter Schluss auf einem Kalender-Feiertag. Die übrigen fehlenden Tage (z. B. Mai bis August 2025, 06.01.2026) sind marktweite Anbieterausfälle und bleiben Lücken.
- **Sperrgrenze des Tageslaufs (09.12.2026, ab 19.12. am wachsenden Universum):** Mehr als 5 % gesperrte Titel (bei 449: 22; `Isolation.maxBlockedFor(n)`) brechen die Veröffentlichung ab; nicht gezählt werden bekannt ungültige Anbietersymbole, die der Lauf gar nicht abfragt (HTTP 422, `refresh.preExcluded`, derzeit 13 Paris-Titel), denn sie sagen nichts über den Lauf aus und ließen sonst nur 9 Plätze für echte Lauffehler (Lauf 08.12.: 24 gesperrt, 11 gezählt).
- **Neuabnahme statt Dauersperre (09.12.2026):** Weicht der Anbieter am Anschluss von der veröffentlichten Reihe ab (geänderter Schluss am letzten veröffentlichten Tag oder Faktor 2 beim ersten neuen Schluss), hält der Lauf die Aktie einmal und schreibt den Beleg nach `refresh.held[].evidence`; zeigt ein Lauf an einem späteren Tag denselben Konflikt mit identischen Werten, wird er abgenommen (`refresh.reaccepted`): veröffentlichte Kurse bleiben unverändert, die neuen Schlüsse beginnen ein eigenes Segment, und die unveränderten Kontinuitäts- und Zulassungsprüfungen entscheiden über die Anzeige (ein Sprung erscheint erst mit 20 sauberen Sitzungen danach).
- **Abgänge (09.12.2026):** Offizielle Delisting-Meldungen stehen in `providers/marketstack/europe-delisting-notices.json` (Quelle mit URL, gebunden an ISIN, Symbol und MIC); der Tageslauf ist der Erzeuger des Registers `refresh.delisted` und setzt eine Aktie auf DELISTED, sobald das Wirksamkeitsdatum erreicht ist oder der Anbieter seit 5 Sitzungen keinen Schluss geliefert hat. Sie bleibt mit Identität im 449er-Universum, wird nicht mehr abgefragt, erscheint ohne Kurs mit dem Hinweis „Delisting“ und zählt nicht gegen die Sperrgrenze (erste Einträge A1OS, PSAN).
- **Firmenlogos Europa (19.12.2026, Owner „Logos wie bei den US-Aktien“):** Jeder geprüfte Europa-Titel ist Mitglied der zentralen Logo-Pipeline (`scripts/discover/build-company-logos.mjs`, Schlüssel = Kürzel der Hauptnotierung, z. B. `SIE.DE`). **Regel:** Emittent nur über ISIN (Wikidata P946), sonst LEI (P1278), nie über Ticker oder Namen; dann Logo aus Wikimedia Commons mit freier Lizenz, sonst Icon der offiziellen Website (Wikidata P856 oder `discover/config/logo-sites.json`), bei DAX/MDAX/SDAX/TecDAX zuletzt Favicon ab 32 px. Dieselbe Sichtprüfung wie US (`logo-reviewed.json`). `credits.json` trägt je Logo die Bindung `europeIssuer` (securityId, ISIN, LEI); nur damit übernimmt `europe-discover-publication.mjs logos` das Logo in `catalog.json` (`logo.key`) und `manifest.logos` – im Tageslauf nach dem Refresh und manuell mit `mode: logos` (ohne Anbieter-Anfrage). Ein bereits geprüftes zentrales Logo (z. B. SAP über die exakte Emittentenzuordnung) bleibt, wenn kein eigenes vorliegt. Karten, Suche, Kopf und die Schiene „Ebenfalls im <Index>“ zeigen das Logo über `logoKey`. Wo das Emittenten-Item kein passendes Logo trägt (Volkswagen AG: nur der Schriftzug „VOLKSWAGEN GROUP“, das runde VW-Zeichen hängt am Marken-Item Q246; Ahold Delhaize mit zwei Items zur ISIN; IMCD ohne P154), nennt `discover/config/logo-commons.json` die Commons-Datei je Titel (20.12.2026); Lizenzregel und Sichtprüfung bleiben dieselben.
- **Europa in Euro (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen. Dollar würde ich nur bei us Aktien verwenden“; „Falls jemand den us Dollar Schalter betätigt bei den Euro Aktien dann bleibt halt einfach Euro stehen.“):** Jede europäische Aktie steht überall in Euro – Kurs, Chart und Achse, Hoch/Tief 12 Monate, Renditen, „Ebenfalls im <Index>“, Europa-Karten, Screener Europa und die Kapitel aus den Geschäftszahlen; der USD/EUR-Schalter ändert daran nichts, US-Seiten bleiben unverändert. Die Daten bleiben in der Börsenwährung (CHF, DKK, SEK, später GBX/NOK); umgerechnet wird nur in der Anzeige über den zentralen FX-Layer (`VUFx.Registry.displayCurrencyForRegion`, `engine.convertListingSeries`, `VUFx.Bootstrap.regionSeries`; im Screener-Erzeuger derselbe Layer in Node). **Regel:** Jeder Schlusskurs mit dem EZB-Referenzkurs seines Tages (fehlt er, der letzte bis 10 Tage davor), Notierung in Pence (GBX) vorher durch 100; fehlt für einen Punkt der Reihe ein Kurs, bleibt die ganze Aktie in ihrer Börsenwährung statt halb umgerechnet. Umgerechnete Kurse nennen leise die Börsenwährung („umgerechnet aus CHF“, Karte „aus CHF“). **Quelle:** EZB-Referenzkurse (öffentlich, kostenlos, `scripts/market/build-fx-history-ecb.mjs`, werktags), die Paare leiten sich aus den Börsenwährungen des Europa-Katalogs ab (`scripts/market/lib/europe-trading-currencies.mjs`), ein neuer Handelsplatz bekommt sein Paar im nächsten Tageslauf. Bewertungskennzahlen (KGV, KUV) rechnen weiter in der Börsenwährung (Schluss `nativeClose`).
- **Bewertung bei fremder Berichts- oder Notierungswährung (20.12.2026):** Der Börsenwert einer Heimatnotierung ist Kurs × Aktien in der Kurswährung (London: Pence ÷ 100 = GBP) und braucht die Berichtswährung nicht; er trägt `valuation.marketCap.currency` und wird in Euro angezeigt. Berichtet der Titel in einer anderen Währung (AstraZeneca, HSBC: USD), rechnen KGV, KUV und FCF-Rendite mit dem EZB-Kurs des Bewertungstags (`valuation.fx`); ohne Kurs (GEL bei Bank of Georgia, die EZB führt ihn nicht) nur der Börsenwert, Kennzahlen mit Grund zurückgehalten. Ein KGV unter 3 bei fremder Berichtswährung gilt als Verwechslung von Aktie und ADS (BP) und hält alles zurück. Nachgezogen ohne neuen Abruf mit `europe-fundamentals.mjs --mode=reindex` (EZB-Kurse aus dem Datenzweig). Die Berichtswährung steht im Kompaktblock immer dran (`geschaeftszahlen.berichtswaehrung`).
- **Nettogewinn aus fortgeführten Geschäften (Abbildung `fiscal-fundamentals-1.2.0`, 20.12.2026):** Fiscal.ai führt den Gewinn der Aktionäre einschließlich aufgegebener Bereiche (Lonza 2025: Verlust durch den Verkauf der Kapsel-Sparte bei 1,1 Mrd. CHF Vorsteuergewinn). Gilt jetzt: Nettogewinn minus Zeile „aufgegebene Bereiche“, ohne Zeile nur im eindeutigen Fall (anderes Vorzeichen als Vorsteuergewinn −/+ Steuern und Abweichung über 10 % des Umsatzes) der Gewinn nach Steuern. Neu geholt werden sofort nur Verdachtsfälle (`Fiscal.netIncomeSuspect`, 24 Titel), alle übrigen mit ihrem nächsten fälligen Bericht. Seit `1.3.0` (25.12.2026) wird nicht mehr abgezogen, wenn der gelieferte Gewinn nachweislich schon fortgeführt ist (gegen Gewinn je Aktie × Aktien und Vorsteuer minus Steuern): Friwo −5,1 statt −24,1 Mio. €.
- **Dividendenrendite Europa (20.12.2026):** „Gezahlte Dividende“ eines Geschäftsjahrs sind die Ausschüttungen während dieses Jahres (bei Jahreszahlern die Dividende fürs Vorjahr). Jede Rendite trägt ihren Zeitraum (`dividendenZeitraum`: GJ oder zwölf Monate, Anzeige „Ausschüttungen im GJ 2025“). Liegt der Kurstag mehr als 180 Tage nach dem GJ-Ende, ist die nächste Ausschüttung schon gezahlt, aber noch nicht in den Daten: Status `DIVIDEND_PERIOD_STALE`, `dividendenRendite` leer, der Wert steht nur auf der Aktienseite als `dividendenRenditeVeraltet` mit „(veraltet)“ (`Unternehmen.dividendeVerorten`, Reindex `dividendePruefen`; Beispiel MBG.DE 11,7 %). Zwölfmonats-Dividenden aus Quartalen (Abbildung 1.2.0) gehen vor. US unverändert.
- **Fundamentalfelder für Europa im Haupt-Screener (20.12.2026):** `products/screener/producer/europe-fundamentals.mjs` hängt an jede Europa-Zeile `fund` (dieselben 41 Spalten wie US aus `build-universe.mjs#fundamentalValues` und dem Katalog, dazu `divYld`), `fundReasons`, `reportingCurrency`; Quelle sind nur die committeten Fiscal-Projektionen, Beträge und Bewertung in Euro über `core/europe-fundamentals.js`. Perzentile rechnet der Screener je Region. **Abweichungen zu US:** Dividendenjahre, Dividendenwachstum und Piotroski bleiben leer (die Projektion trägt keine Reihen über viele Jahre); Banken, Versicherer und Kapitalmarkt (`reportingTemplate`) bekommen `FIN_NA` wie US über SIC; die Bewertung braucht einen Euro-Kurs (sonst `NO_EUR_PRICE`); `dividendYield` (Spalte `divYld`) ist heute nur für Europa befüllt (US-Dividendenrendite liegt nicht im US-Universum). Leere Zellen nennen den Grund (Verlust, keine Dividende gemeldet, für Banken und Versicherer nicht definiert …). US-Zeilen sind vor und nach dem Umbau byte-gleich (`universe-US_REAL*.json` ohne `generatedAt`).
- **Screener Europa** (`/screener/europa/`): eigene einfache Kursspalten neben dem US-Screener, kein Fachmodell. Daten bei der Veröffentlichung aus den Europa-Reihen (`products/screener/producer/build-europe.mjs`), Regel in `screener/europe-close-metrics.js`. **Regel:** Kursveränderung 1M/3M/6M/1J (21/63/126/252 Börsentage des exakten Handelsplatzes), Abstand zum 52-Wochen-Hoch und zur 50-Tage-Linie stehen nur, wenn mindestens 90 % der Börsentage im Fenster einen veröffentlichten Schluss haben (Kursveränderung zusätzlich am ersten und letzten Tag) und kein Sprung über 40 % zwischen zwei Schlüssen liegt (unbereinigt, möglicher Split); sonst bleibt das Feld leer. Abdeckung 06.11.: 435 Aktien, 1M 433, 3M 427, 6M 152, 1J 147, 52W 149, SMA50 429. Wie Discover blendet die Seite Aktien mit mehr als drei abgeschlossenen Börsentagen Rückstand aus.

## 4. Datenfluss

```
quant/data/market/factors/factors-GATE_500.json   (real, Tiingo)
quant/data/market/scale/universe-GATE_500.json    (Sektor/Boerse)
quant/data/market/golden-preview/daily/*.json     (Bars der Golden Five)
quant/data/technical/instruments/*.json           (Bundles inkl. Elliott)
quant/engines/mock-generator.js                   (Modelluniversum)
        │
        ▼  scripts/discover/build-discover-data.mjs
        │  · market-factors.js fuer beide Universen
        │  · Leadership/Momentum/RS/Breakout aus discover/methodology
        │  · Perzentile je Universum, Signale, Badges
        │  · display-policy.js entscheidet ueber jede Kursreihe
        ▼
discover/data/
  meta.json                       Gates, Universen, Realtime-Zustand
  rows/<UNIVERSE>/<row>.json      fertige Zeilen-Payloads (24 Karten)
  sectors → rows/.../sector-leaders.json
  search/<UNIVERSE>.json          Suchindex (ein Abruf)
  stocks/<UNIVERSE>/<SYM>.json    Detailseiten
        │
        ▼  discover/app.js (Hash-Router, statisch)
   Startseite = 1 Abruf meta + 1 Abruf je Zeile. Nie ein Abruf je Titel.
```

Die statische Entsprechung der im Auftrag genannten Endpunkte:

| Auftrag | Auslieferung |
|---|---|
| `GET /api/discover/52-week-highs` | `discover/data/rows/US_REAL/new-52-week-highs.json` |
| `GET /api/discover/market-leaders` | `discover/data/rows/US_REAL/market-leaders.json` |
| `GET /api/discover/momentum` | `discover/data/rows/US_REAL/momentum-leaders.json` |
| `GET /api/discover/breakouts` | `discover/data/rows/US_REAL/breakout-watch.json` |

## 4a. Experience-Schicht (Redesign)

Discover trägt eine eigene, dunkle Oberfläche — die einzige im Repository.
Sie liegt vollständig in `discover/` und ist an `body.dx` und `.dx-*`
gebunden; keine bestehende Vision-Universe-Seite kann davon betroffen sein.

| Baustein | Datei | Rolle |
|---|---|---|
| Experience-Tokens | `discover/discover.css` | `--discover-bg/-surface/-text/-radius/-card-width/-hero-height/-motion-*` |
| Eingangsfläche | `discover/ui/hero.js` | Featured-Titel mit Signal, Kennzahlen, Datenbild, Wechsel |
| Poster | `discover/ui/cards.js` | vier Formen: Rang, Landschaft, Standard, kompakt |
| Sektorkachel | `discover/ui/cards.js` | kleine Rangliste je Sektor statt Kartenstapel |
| Suche | `discover/ui/search.js` | Vollbild-Overlay, Tastatur (`/`, ↑↓, Enter, Esc) |
| Begründung | `discover/engines/narrative.js` | „Warum steht dieser Titel hier?" — deterministisch |
| Renditepfad | `scripts/discover/build-discover-data.mjs` | `performancePath`: fünf Stützstellen aus r12/r6/r3/r1 |
| Einordnung | `discover/engines/einordnung.js` | Ebene 2: Wachstum, Bewertung, Trend, Risiko als Wort mit Schwelle — dazu die Waage aus Chancen und Risiken |
| Geschäftszahlen | `discover/engines/unternehmen.js` | Zwölfmonatswerte aus SEC-Quartalen bzw. dem Modellsatz; ohne Quelle bleibt alles `null` mit Begründung |
| Swipe | `discover/ui/swipe.js` | Gesten, Tastatur, Fortschritt, Prefetch und Analytics-Haken für alle Sammlungen |
| Einzeln entdecken | `discover/ui/feed.js` | Ein Titel pro Bildschirm, `scroll-snap`, endliche Liste, `#/einzeln/<Universum>` |
| Klartext | `discover/engines/klartext.js` | Die Übersetzungsschicht: aus Kennzahlen wird EINE Aussage, EINE Zahl, EIN Zusatz — deterministisch, ohne Sprachmodell |
| Stock-Artwork | `discover/ui/artwork.js` | Das Datenbild je Titel — Verlauf, Volatilitätsband, Spannenlage, Hochmarke, Wasserzeichen |
| Farbwelten | `discover/methodology/discover-v1.json`, `discover/discover.css` | `data-world` → `--w/-2/-glow/-soft`; Atmosphäre statt gefärbter Kacheln |
| Firmennamen | `discover/config/company-names.json` | 512 kuratierte Schreibweisen, `CURATED_EDITORIAL`, nachrangig zu den vier Repository-Quellen |
| Dunkler Header | `assets/site-navigation.js` | `theme="dark"`, ausschließlich von `discover/index.html` gesetzt |

**Der Renditepfad** ist die Antwort auf die Redistributionsgrenze: aus den
freigegebenen Renditen lässt sich der Kursstand relativ zu heute
zurückrechnen (`P(-12M)/P(heute) = 1/(1+r12)`). Damit bekommt **jeder**
reale Titel einen sichtbaren Verlauf — ohne ein einziges absolutes
Kursniveau. Die Stützstellen sind markiert; zwischen ihnen wird nichts
interpoliert.

**Mehrfachnennungen** (Regeln in `discover/app.js`, `DEDUP`): die
stärksten Titel stehen naturgemäß in mehreren Ranglisten, und dass ein
Marktführer zugleich ein neues Jahreshoch macht, ist der Befund, den man
sehen will. Ein Titel darf deshalb zweimal auf der Startseite stehen, eine
Reihe verträgt höchstens drei Zweitnennungen, und derselbe Titel steht nie
in zwei gleichartigen Reihen direkt untereinander. Jede Zweitnennung sagt
als Text, woher man den Titel kennt. Sortiert wird nie um — es wird nur
entfernt, und TOP 10 wird gar nicht gefiltert. Die vollständigen
Ranglisten bleiben über „Alle anzeigen" erreichbar.

**Bewegung** folgt drei Tokens (150 / 260 / 520 ms) und respektiert
`prefers-reduced-motion` vollständig: keine Einblendungen, kein
automatischer Wechsel der Eingangsfläche, keine Hover-Skalierung.

### Suche (29.11.2026)

Eine Suchlogik für alle Suchfelder: `core/search.js` (UMD). Discover/globale Suche (`core/discover-universe.js#query`), Fundamental (`fundamental/engine/model.js#search`) und Screener „Aktie suchen“ rufen sie; keine zweite Kopie.

- **Rangfolge:** genauer Name, genaues Kürzel (`brk.b`/`brk-b`/`brk b`/`brkb`), Wortanfang, Kennung (Alias, ISIN, WKN), enthalten, zuletzt ähnliche Schreibweise. Genaue Treffer stehen immer vor unscharfen.
- **Tippfehler:** Damerau-Levenshtein mit Längenschranke (4–6 Zeichen ein Fehler, ab 7 zwei), nur wenn die genaue Suche weniger als fünf Treffer hat; Wörter unter vier Zeichen und Kürzel werden nie unscharf verglichen. Die Oberfläche überschreibt solche Treffer mit „Meintest du?“.
- **Zwei Notierungen desselben Unternehmens** (SAP an Xetra und in den USA) bleiben zwei Treffer, weil es zwei Wertpapiere mit eigenem Kurs, eigener Währung und eigener Seite sind; sie tragen Handelsplatz und Währung („Xetra · EUR · Heimatbörse“, „US-Notierung · USD“), die Heimatbörse steht zuerst.
- **ISIN/WKN:** ISINs liegen nur für die Europa-Titel vor; die WKN wird für deutsche ISINs aus deren Aufbau gelesen (`DE000` + WKN + Prüfziffer). Für US-Titel fehlt eine CUSIP-/ISIN-Quelle im Wertpapierstamm; eine ISIN- oder WKN-förmige Eingabe ohne Treffer bekommt einen Hinweis statt „nichts gefunden“.
- **Begriffe:** `core/search-terms.json` (Erzeuger `scripts/core/build-search-terms.mjs`, Vertragstest `core/tests/search.test.mjs`) sammelt vorhandene Erklärungen aus Screener-Kriterien, Technical-Glossar und Academy; die Suche zeigt sie als Gruppe „Begriffe“. ETFs sind nicht in der Suche.
- **Einträge ohne Firmennamen** tragen im globalen Index ihr Kürzel als Anzeigenamen (`nameFallback`).

## 4b. Drei Ebenen (Consumer Layer)

Discover zeigt auf der ersten Ebene keine Scores mehr. Die Trennung:

| Ebene | Ort | Inhalt |
|---|---|---|
| 1 — Entdecken | Startseite, Karten, Suche | Firmenname, eine Aussage, eine Rendite, Verlauf, ein Zusatz |
| 2 — Aktienseite | Kopf bis „Warum steht sie hier" | Kurs bzw. Klartext-Zahl, Zeitachse 1/3/6/12 Monate, Jahresspanne, Begründung in einem Satz |
| 3 — Analyse | ab „Ab hier: die Analyse" | Scores, Perzentile, Vorsprung gegen die Benchmark, Kennzahlen, Technical Intelligence, Chart-Werkzeuge, Herkunft |

Die Übersetzung macht `discover/engines/klartext.js` im **Build**; jede
ausgelieferte Karte trägt ihr `plain`-Objekt, und `verify-discover-data.mjs`
rechnet jeden Satz nach. Details: `docs/archiv/VU_DISCOVER_CONSUMER_LAYER.md`.

Ebene 2 ergänzt `einordnung.js` (vier Einordnungen mit Schwelle, Chancen
und Risiken) und `unternehmen.js` (Umsatz, Gewinn, Marge, KGV — nur wo
Daten vorliegen: fünf reale Titel aus SEC-Einreichungen, das
Modelluniversum vollständig, sonst `null` mit Begründung). Details:
`docs/archiv/VU_DISCOVER_STOCK_EXPERIENCE.md`.

## 5. Engines

| Engine | Datei | Aufgabe |
|---|---|---|
| Contract | `discover/engines/contract.js` | Jedes Feld traegt Wert **und** Status |
| 52-Wochen-Hoch | `discover/engines/high52w.js` | Referenz vorberechnet, Laufzeit vergleicht eine Zahl |
| Scoring | `discover/engines/scoring.js` | Leadership/Momentum/RS/Breakout, Perzentile |
| Indikatoren | `discover/engines/indicators.js` | EMA, SMA, RSI, MACD, Bollinger, ATR, rel. Volumen |
| Technical Intelligence | `discover/engines/technical-intelligence.js` | Uebersetzt den Elliott-Befund, erzeugt keinen |
| Begründung | `discover/engines/narrative.js` | Befunde und Gegenargumente aus festen Schwellen |
| Realtime | `discover/engines/realtime-source.js` | Sitzung, Aktualitaet, Tick-Anwendung |

### Market Leadership Score

0–100, deterministisch, konfigurierbar in
`discover/methodology/discover-v1.json`:

| Komponente | Gewicht | Spanne (0 → 1) |
|---|---|---|
| Abstand zum 52-Wochen-Hoch | 0.20 | −30 % → 0 % |
| Momentum 3M | 0.10 | −20 % → +40 % |
| Momentum 6M | 0.12 | −25 % → +60 % |
| Momentum 12-1M | 0.15 | −30 % → +80 % |
| Relative Staerke 12M | 0.15 | −20 % → +40 % |
| Relative Staerke 3M | 0.08 | −10 % → +20 % |
| Trendqualitaet (MA-Struktur) | 0.12 | 0 → 4 von 4 |
| Volumenbestaetigung | 0.04 | 0.7× → 1.3× |
| Drawdown-Resilienz | 0.04 | −50 % → −5 % |

Eine fehlende Komponente wird **nicht mit 0 bewertet**, sondern aus der
Gewichtung genommen; die Abdeckung steht im Ergebnis. Unter 60 % Abdeckung
gibt es keinen Score, sondern `INCOMPLETE`.

### 52-Wochen-Hoch

Vorberechnetes rollierendes Hoch (Vergleichsfenster **ohne** den aktuellen
Tag), zur Laufzeit ein Vergleich gegen eine Zahl. Beruecksichtigt:
Split-Bereinigung (`SPLIT_ADJUSTED`), Handelstage, zu kurze Historie,
veraltete Kurse (`stale` statt `false`), verschiedene Kursarten
(`priceSeriesMismatch`) und zurueckgehaltene Referenzniveaus. Beide Lesarten
der bestehenden Faktorenengine bleiben unterscheidbar: Tageshoch auf dem
Jahresmaximum (`touchedHigh`) und Schlusskurs darauf (`closeAtHigh`).

## 6. Realtime vs. periodisch (§11)

| Realtime (bei einem Tick) | Periodisch (im Build) |
|---|---|
| Kurs | Leadership Score |
| Tagesveraenderung | Momentum Score |
| Neues 52-Wochen-Hoch | Relative Staerke |
| Intraday-Ausbruch | Perzentile, gleitende Durchschnitte |

**Heute liefert Discover keine Echtzeitkurse.**
`ENABLE_PUBLIC_LIVE_MARKET_DATA` ist `false` und fuer Realtime liegt keine
Anzeigeerlaubnis vor. Die Oberflaeche zeigt deshalb `SCHLUSSKURS` mit Datum
und den tatsaechlichen Sitzungszustand — nie einen LIVE-Punkt ohne
Live-Daten. Die Schicht ist verdrahtet und getestet: sobald Gate und
Erlaubnis stehen und eine Kursquelle verbunden ist, meldet
`realtime-source.js` `live` und `applyTick` aktualisiert genau die vier
Realtime-Felder.

## 7. Elliott Wave / Technical Intelligence (§7)

Discover erzeugt **keine** Wellenzaehlung. Es liest den Befund der
bestehenden Beta-Engine aus dem Technical-Bundle und uebersetzt ihn in vier
Zustaende: `unavailable`, `calculating`, `available`, `lowConfidence`.
`AMBIGUOUS` wird nicht zu einem Ergebnis geschoent, eine Konfidenz unter 50
wird herabgestuft, und die Confidence bleibt ein Method Fit — keine
Wahrscheinlichkeit. Fuer Titel ohne Bundle steht der Grund da, wo sonst die
Zaehlung stuende.

## 8. Pruefung

```
node --test "discover/tests/*.test.mjs"        82 Tests
node scripts/discover/verify-discover-data.mjs ~7.600 Nachrechnungen
```

Die Nachrechnung prueft unter anderem, dass im realen Universum **kein**
absolutes Kursniveau ausgeliefert wird (ausser fuer die freigegebenen
Titel) — der Guard ist mit einer eingeschleusten Verletzung geprueft worden.

## 9. Grenzen dieser Fassung

* Firmennamen liegen fuer das reale Universum nur fuer 15 kuratierte Titel
  vor; die Anbieter-Tickerliste fuehrt keine Namen. Karten zeigen dann den
  Ticker, das Feld traegt `SOURCE_MISSING`.
* Sektorfilter gelten nur fuer die 100 kuratierten Titel; Marktkapitalisierung
  liegt fuer reale Titel nicht vor, deshalb gibt es dort keine Cap-Buckets.
* Charts gibt es fuer die fuenf freigegebenen realen Titel und fuer die
  Titel des Modelluniversums, die in einer Zeile erscheinen.
* Intraday (1D/5D) bleibt abgeblendet, solange `ENABLE_LIVE_MARKET_DATA`
  aus ist.


## V3 (2026-09-13)

Die Startseite ist ein Manifest (`discover/data/home/<U>.json`, in Stücken),
gerechnet von `buildHome` mit `discover/engines/relevance.js`. Karten tragen
`priceSeries` (Chart Truth Contract) sowie `was` und `recognitionTier` aus
`discover/config/company-recognition.json`. Der rebasierte Renditepfad wird
nicht mehr gezeichnet; ohne Kursreihe steht die Renditeleiter
(`discover/ui/microchart.js`). Vollständig in `docs/archiv/VU_DISCOVER_V3.md`.

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [COMPANY_INTELLIGENCE_DISCOVER_BETA.md](COMPANY_INTELLIGENCE_DISCOVER_BETA.md)
- [DISCOVER_FRONTEND_REFACTOR_2026-09.md](archiv/DISCOVER_FRONTEND_REFACTOR_2026-09.md)
- [DISCOVER_IM_BLICK.md](DISCOVER_IM_BLICK.md)
- [VU_DISCOVER_COMPANY_MASTER_INTEGRATION.md](archiv/VU_DISCOVER_COMPANY_MASTER_INTEGRATION.md)
- [VU_DISCOVER_CONSUMER_LAYER.md](archiv/VU_DISCOVER_CONSUMER_LAYER.md)
- [VU_DISCOVER_EXPERIENCE_REDESIGN.md](archiv/VU_DISCOVER_EXPERIENCE_REDESIGN.md)
- [VU_DISCOVER_FULL_UNIVERSE_LIVE.md](archiv/VU_DISCOVER_FULL_UNIVERSE_LIVE.md)
- [VU_DISCOVER_MARGIN_UNIT_ROOTCAUSE.md](archiv/VU_DISCOVER_MARGIN_UNIT_ROOTCAUSE.md)
- [VU_DISCOVER_NAMESPACE_CLEANUP.md](archiv/VU_DISCOVER_NAMESPACE_CLEANUP.md)
- [VU_DISCOVER_PRICE_COVERAGE.md](archiv/VU_DISCOVER_PRICE_COVERAGE.md)
- [VU_DISCOVER_PRICE_DATA_COMPLETION.md](archiv/VU_DISCOVER_PRICE_DATA_COMPLETION.md)
- [VU_DISCOVER_STOCK_EXPERIENCE.md](archiv/VU_DISCOVER_STOCK_EXPERIENCE.md)
- [VU_DISCOVER_V3.md](archiv/VU_DISCOVER_V3.md)
- [VU_DISCOVER_V3_COLLECTION_AUDIT.md](VU_DISCOVER_V3_COLLECTION_AUDIT.md)
- [VU_DISCOVER_V3_NETFLIX_BUILD.md](VU_DISCOVER_V3_NETFLIX_BUILD.md)
- [VU_DISCOVER_V4_1_CONSUMER_MASTER.md](archiv/VU_DISCOVER_V4_1_CONSUMER_MASTER.md)
- [VU_DISCOVER_V4_CONSUMER_EXPERIENCE.md](archiv/VU_DISCOVER_V4_CONSUMER_EXPERIENCE.md)
- [VU_DISCOVER_VISUAL_IDENTITY.md](archiv/VU_DISCOVER_VISUAL_IDENTITY.md)
- [discover-v2/audit-visual-generation.md](archiv/discover-v2/audit-visual-generation.md)
- [discover-v2/orchestrator.md](archiv/discover-v2/orchestrator.md)
- [discover-v2/premium-contract-audit.md](archiv/discover-v2/premium-contract-audit.md)
- [discover-v2/premium-design-qa.md](archiv/discover-v2/premium-design-qa.md)
- [discover-v2/premium-orchestration.md](archiv/discover-v2/premium-orchestration.md)
- [discover-v2/visual-generation.md](archiv/discover-v2/visual-generation.md)
- [discover20/IDENTITY_RECLASSIFICATION.md](archiv/discover20/IDENTITY_RECLASSIFICATION.md)
- [discover20/INTEGRATION_REPORT.md](archiv/discover20/INTEGRATION_REPORT.md)
- [discover20/PRODUCT_INTEGRATION.md](archiv/discover20/PRODUCT_INTEGRATION.md)
- [discover20/PUBLIC_DISPLAY_RELEASE.md](archiv/discover20/PUBLIC_DISPLAY_RELEASE.md)
- [europe-discover20/ESEF_FOLLOW_UP.md](archiv/europe-discover20/ESEF_FOLLOW_UP.md)
- [europe-discover20/SCREENER_LOGOS.md](archiv/europe-discover20/SCREENER_LOGOS.md)
- [europe-discover20/close-chart-quality.md](archiv/europe-discover20/close-chart-quality.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [VU_DISCOVER_CONSOLIDATION.md](archiv/2026/VU_DISCOVER_CONSOLIDATION.md)
- [VU_DISCOVER_DELIVERY_REPORT.md](archiv/2026/VU_DISCOVER_DELIVERY_REPORT.md)
