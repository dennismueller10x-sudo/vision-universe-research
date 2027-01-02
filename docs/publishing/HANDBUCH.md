# Publishing – Aktienmagazin, Insights und Reports

Ein Handbuch für alles Redaktionelle: das Wochenheft (Abschnitte 1–7) und die Tagesartikel unter `/insights/` mit den
Reports unter `/reports/` (Abschnitt 8).

| Was | Wo |
|---|---|
| Heft-System (Build, Prüftor, Vorlagen, Design) | `docs/publishing/system/` |
| Ausgabe Nr. 01 vom 09.11.2026 (30 Seiten), eingefroren | `docs/publishing/ausgaben/2026-11-09-nr01/` (PDF in `pdf/`, Vorschau `vorschau/index.html`, Prüfbericht Codex) |
| Erstes Konzept (5 Seiten Magazin, 5 Seiten Aktienreport AMD), eingefroren | `docs/publishing/konzept-2026-11/` |
| Insights: Artikel, Build, Tests | `products/insights/`, Seiten unter `insights/` und `reports/` |
| Bildaufträge (Higgsfield) | `brand-media/publishing/` |
| Marktbriefing: Konzept, Quellen- und Frischeregeln | Abschnitt 10 |


Heft: Stand 09.11.2026, nach dem Umbau gemäß Codex-Prüfung ([Prüfbericht](ausgaben/2026-11-09-nr01/PRUEFBERICHT_CODEX.md)).
Ziel: jede Woche eine neue Ausgabe, ohne Vorlagen, CSS oder Werkzeuge anzufassen. Je Ausgabe neu sind nur Daten,
Texte, Quellen und Bilder.
**Rhythmus (Owner 25.12.2026):** Das Heft erscheint derzeit nicht jede Woche (bisher Nr. 01, KW 46); das kann sich ändern. Öffentliche Texte (www, `/insights/`) nennen deshalb keinen Rhythmus, nur die Ausgabe.

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

## 1. Aufbau

```text
docs/publishing/
  system/                    stabil, ändert sich nur in eigenen PRs
    build.mjs                setzt die Ausgabe zusammen, nummeriert, prüft (Prüftor), rendert PDF/PNG/Vorschau
    build-data.mjs           Datenschnappschuss einer Ausgabe (eingefroren, mit Daten-Commit und Stichtagen)
    templates.mjs            Seitenvorlagen (heute: "aktie" für Titelthema-Aktien und Einzelanalysen)
    lib.js  charts.js  mag.css   Bausteine, Charts, Design-System
  ausgaben/<datum>-nr<NN>/   eine Ausgabe
    ausgabe.json             Nummer, Datum, KW, Redaktionsschluss, Datenfenster, Aktienlisten, Seitenfolge, Quellen je Seite, Inhaltsverzeichnis
    seiten/<id>.html         frei gestaltete Seiten (Platzhalter statt fester Daten)
    seiten/_kennzahlen.html  kleine Kennzahl-Bausteine für Texte (VUM.k)
    inhalt/<id>.json         Inhalte für Vorlagen (Text, Zitat, Bild, Kasten)
    fakten.json              Quellenregister (ID, Medium, Titel, Datum, URL, Status) und Zitatregister (Original + Sprecher)
    data.js                  eingefrorener Datenschnappschuss
    RECHERCHE.md             Faktenblatt (Aussage → Quelle)
    img/  pdf/  vorschau/
```

Bauen (Chromium/Playwright vorinstalliert):

```bash
node docs/publishing/system/build.mjs docs/publishing/ausgaben/2026-11-09-nr01 --scale 2 --vorschau --out /tmp/heft
```

Das **Prüftor** endet mit Exit-Code 1 bei: fehlenden Bildern, JS-Fehlern, Text über Seiten- oder Fußzeilenrand, unbekannten
Seiten-IDs in `{{seite:…}}`, unbekannten Quellen-IDs, Seiten ohne Quellen (außer `"quellen": false` in `ausgabe.json`).
Gewollter Anschnitt: Attribut `data-bleed`.

## 2. Automatisch erzeugt

- **Seitenzahlen** aus der Reihenfolge in `ausgabe.json`. In Texten `{{seite:chart}}` statt einer Zahl.
- **Inhaltsverzeichnis** (S. 3) aus den `toc`-Einträgen (`bild` = Bildzeile, ohne Bild = „Außerdem“).
- **Kopf- und Fußzeilen** mit Nummer und Datum; Fußzeile mit den **Quellennummern** der Seite.
- **Quellenverzeichnis** (Impressum): einmal nummeriert, mit anklickbaren Links im PDF.
- **Platzhalter:** `{{nr}} {{datum}} {{kw}} {{schluss}} {{datenstand}} {{datenstandKurz}} {{root}}`.
- **PDF** mit Lesezeichen (Outline) und Tags; **Vorschau** mit `--vorschau`.

## 3. Heftaufbau

Standard **24 Seiten**, bis **32** bei starker Nachrichtenlage (Nr. 01: 30). Gerade Seitenzahl; für Druck auf 4 teilbar machen.
Jede Ausgabe hat **mindestens vier App-Seiten** im vollen Seitenformat (Owner 09.11.2026). Sie sagen klar, was Vision Universe
ist: Analyse-Software für Aktien, die jeden Abend über 5.600 US-Aktien nach festen Regeln durchrechnet und in Klartext erklärt.

| Seite | Rubrik |
|---|---|
| 1 | Cover |
| 2 | **App 1** „Investieren mit Weitblick“: fünf iPhones mit Live-Screens (Discover, Quant, Fundamental, Supertrader, Hedgefonds), Kennzahlen, QR |
| 3 | Editorial und Inhalt |
| 4–5 | Das war die Woche, Zahlen der Woche |
| 6–13 | Titelthema: Auftakt mit Story, Daten, 4–6 Aktienseiten (Vorlage `aktie`), Lesarten und Termine |
| 14 | **App 2** „Was ist Vision Universe?“: Daten, Regeln, Klartext; für wen |
| 15–16 | Zwei Einzelanalysen (Vorlage `aktie`) |
| 17–18 | Berichtssaison: größte Anstiege und Rückgänge |
| 19–20 | Hedgefonds-Radar |
| 21–23 | Chart der Woche, Screening, Markt-Radar |
| 24 | **App 3** „Die Werkzeuge hinter diesem Heft“ (Technical, Hedgefonds, Fundamental) |
| 25–27 | Konjunktur, Deutschland und Europa, Termine |
| 28 | Quick-Check mit Newsletter-Kasten |
| 29 | Impressum, Hinweise, Quellen |
| 30 | **App 4** Rückseite |

Für 24 Seiten: Titelthema auf 4 Aktien kürzen, Szenarien-Seite und eine Einzelanalyse weglassen; die vier App-Seiten bleiben.

## 4. Wöchentlicher Ablauf

1. **Ausgabe anlegen:** Vorwochen-Ordner kopieren nach `ausgaben/<datum>-nr<NN>/`, `img/hf-*`, `pdf/`, `vorschau/`, `data.js` löschen. In `ausgabe.json` Nummer, Datum, KW, Redaktionsschluss, Datenstand, `daten.fenster` (letzter Freitag der Vorwoche bis letzter Handelstag; Feiertage beachten) und Aktienlisten setzen.
2. **Daten einfrieren:** `node docs/publishing/system/build-data.mjs docs/publishing/ausgaben/<ordner>`. Schreibt `data.js` mit `snapshot` (Daten-Commit, Stichtage je Produkt). Ein vorhandener Schnappschuss wird nicht überschrieben (`--neu` nur bewusst).
3. **Themen wählen** aus `data.js` (größte Bewegungen, Berichtssaison, Politik). Jede Geschichte braucht einen Anlass aus der Woche.
4. **Recherche:** je Strang ein Rechercheauftrag. Jede verwendete Quelle als ID in `fakten.json` (Medium, Titel, Datum, URL; ohne URL `status: "offen"`), wörtliche Zitate zusätzlich im Zitatregister. Widersprüche als Spanne oder weglassen.
5. **Bilder:** zuerst Vorrat und echte App-Screens nutzen; neue Motive nur für Cover, Titel und wenige Leitbilder. Bildregeln in Abschnitt 5.
6. **Schreiben:** Aktienseiten als `inhalt/<id>.json` (3–5 Absätze, ca. 1.300–1.900 Zeichen), übrige Seiten in `seiten/`. Kennzahlen nur über `data-k`/`VUM.C(t)`. Quellen-IDs je Seite in `ausgabe.json`.
7. **Bauen und prüfen:** Prüftor muss bestehen, dann jede Seite ansehen. Wortwahl prüfen (Abschnitt 6).
8. **Ausgeben:** PDF nach `pdf/`, `--vorschau` für die Blätter-Vorschau, PR mit grüner CI.
9. **Freigabe:** Veröffentlichung und Rechtstexte brauchen die Owner-Freigabe.

## 5. Design und Bildsprache

- Farben: Weiß, Schwarz, Neongrün `#c8f531`, Graustufen. Plus = neongrüne Pille, Minus = schwarze Pille (auf Schwarz weiß).
- Schrift: Inter. Fließtext 9,6 pt, Unterzeile 11 pt, Kleintext mindestens 7 pt. Lieber kürzen als verkleinern.
- **Bildsprache künftig heller (Owner 08.11.2026):** dunkle Seiten sind in Ordnung, Bilder aber nicht düster. Tageslicht
  oder helles Studio, viel Weiß und Hellgrau, Neongrün als Akzent, freundlich und klar statt Gewitter und Low-Key. Stil-Satz
  für Higgsfield-Aufträge (Qwen Image 3, 2k):

  > Bright editorial photograph for a premium finance magazine, clean daylight or bright studio lighting, white and light
  > grey surroundings, vivid lime-green accents, optimistic and clear, high detail, photorealistic, no text.

  Negativ: `text, letters, numbers, logo, watermark, cartoon, dark, gloomy, low-key, night, storm, face, recognizable person`.
- KI-Bilder tragen „KI-Bild“; keine echten Personen, keine fremden Logos im Bild. Charts nur aus Daten (`charts.js`).
- **Gestaltung hell (Owner 09.11.2026):** Grundton Weiß und Hellgrau `#f4f5f0`, Neongrün als Fläche erlaubt; schwarze Seiten
  sparsam (Rückseite, einzelne Kästen).
- App-Seiten nur mit echten Screens der neuen App (`docs/design/redesign-2027`). Aufnahme `img/live-*.jpg`: lokalen Server im
  Repo starten (`python3 -m http.server`), Seite in Playwright mit iPhone-Größe (390 × 844, Faktor 3) öffnen, Bildschirmfoto.
  Nur Screens mit echten Daten (keine „Daten nicht verfügbar“), ohne persönliche Daten und ohne Empfehlungswörter.
- **PDF-sicher gestalten:** keine halbtransparenten `radial-gradient`- oder großen, weichgezeichneten `box-shadow`-Flächen. Manche
  PDF-Betrachter (iOS, Vorschau) zeigen sie als grüne oder graue Rechtecke. Leuchten nur als Bild (`.glowimg`, Datei
  `system/glow-lime.png`), iPhones mit Rand statt Schatten.
- Bildaufträge laufen über den Workflow „Brand Media · Higgsfield Bilder“ und müssen auf `main` liegen; je Gruppe ist nur ein wartender Lauf möglich.

## 6. Regeln

- **Wortwahl** nach `docs/legal/WORTWAHL.md`: beschreiben statt auffordern, kein Kursziel, „größte Anstiege/Rückgänge“, „Stärken/Schwächen laut Kennzahlen“, keine unbelegten Superlative (Vergleichsgruppe nennen), keine Kausalschlüsse aus Trefferlisten.
- **Zahlen:** VU-Daten mit Stichtag (Datenkasten zeigt das Quartal der SEC-Daten); recherchierte Zahlen mit Quellen-ID; eigene Rechnungen benennen; Zeitfenster einheitlich (Woche = `daten.fenster`).
- **Zitate:** nur wörtlich mit Anführungszeichen, sonst Paraphrase ohne Anführungszeichen; Sprecher und Medium am Zitat.
- **Recht** (keine Rechtsberatung): Impressum (§ 8 LPresseG BW, § 18 Abs. 2 MStV), Zitatquelle (§ 63 UrhG), KI-Bild-Hinweis, „Keine Anlageberatung“ in jeder Fußzeile.
- **Kanäle:** www.visionuniverse.de (Newsletter), Instagram und TikTok `@app.visionuniverse`, App „bald verfügbar“.

## 7. Fahrplan (Rest aus der Codex-Prüfung)

| Prio | Aufgabe | Stand |
|---|---|---|
| P0 | Ausgabe einfrieren (Snapshot mit Commit und Stichtagen) | erledigt (`build-data.mjs`, `data.js.snapshot`) |
| P0 | Quellen- und Zitatregister | erledigt (`fakten.json`); offene Fundstellen im Register mit `status: "offen"` nachtragen |
| P0 | Prüftor mit Exit-Code | erledigt (Überlauf, Fußzeile, Bilder, Seiten- und Quellen-IDs) |
| P1 | `ausgabe.json`, automatische Seitenzahlen, Inhalt, Querverweise | erledigt |
| P1 | Vorlagen statt HTML je Seite | begonnen: Vorlage `aktie` (7 Seiten); weitere Vorlagen für Kartenseiten (Das war, Anstiege/Rückgänge, Zahlen) |
| P1 | Lesbarkeit | erledigt fürs PDF (größere Schrift, eine Spalte auf Aktienseiten); offen: einspaltige HTML-Leseansicht fürs Handy |
| P1 | Markt-Radar mit Veränderung zur Vorwoche, Rubrik „Was wurde aus unserem Thema?“ | offen, ab Nr. 02 |
| P2 | Bildaufträge vom Arbeitszweig statt nur von `main` | offen (Workflow-Änderung, eigener PR) |
| P2 | Rechtstexte aus `assets/legal-notices.json` einbinden; Zitatrecht, KI-Kennzeichnung, Eigenwerbung anwaltlich bestätigen | offen, Owner-Freigabe |

Bekannt: Der Kerntest `core/tests/stock-availability.test.mjs` scheitert derzeit auch auf `main` (datenabhängig, nicht Publishing).

## 8. Insights: Artikel, Aktienmagazin, Reports

Owner-Entscheidungen 09.11.2026: kein Newsticker, sondern **ein bis zwei Themenartikel am Tag** (ein großer Wert, ein
Nebenwert oder ein Zukunftsthema), jeweils mit dem Teil, den nur Vision Universe hat: „So zeigt Vision Universe …“ mit
echten App-Screens. Unter `/insights/` stehen die Artikel, das **Aktienmagazin** (`/insights/magazin/`, online lesen und PDF)
und die **Reports** (`/insights/reports/`, erst mit dem ersten fertigen Report gefüllt; das alte XPeng-Muster ist nicht mehr
verlinkt, das alte `/magazin/` leitet auf das Aktienmagazin um).
Alles frei lesbar und für Google und KI-Suchen gebaut (statisches HTML, `NewsArticle`-JSON-LD, Sitemap
`/insights/sitemap.xml`, RSS `/insights/feed.xml`), Rohstoff für Reels, X, TikTok und das Wochenheft.

**Ablauf je Artikel**

1. Thema wählen (Anlass aus dem Tag), recherchieren, jede Zahl mit Quelle. Quellen kommen mit Adresse in `quellen`.
2. `products/insights/artikel/<datum>-<slug>.json` anlegen (Vorlage: ein bestehender Artikel). Abschnitte als HTML-Absätze;
   der Abschnitt mit `"daten": "<TICKER>"` bekommt danach den App-Teil (Kennzahlen-Kacheln, drei iPhones, Gesundheitscheck, 13F).
3. Daten einfrieren: `node products/insights/snapshot.mjs <artikel.json>`, App-Screens aufnehmen:
   `node products/insights/screens.mjs <artikel.json>` (neue Aktienseite `/aktie/#/<T>` im dunklen Design an drei Stellen: Kurs,
   Analyse aus den Modulen, Das Geschäft; fehlt ein Abschnitt, entfällt die Ansicht, mindestens zwei je Ticker; nach `insights/img/app/`).
   Diagramme im Text (Owner 18.11.2026): `abschnitte[].diagramm` mit `art` `saeulen` oder `balken`, gebaut als statisches
   HTML in `products/insights/build.mjs` (`diagramm()`), geprüft in IN-2; der Tageslauf setzt sie, wo Zahlen im Text stehen.
   Die Datenbox im Artikel zeigt nur Kacheln mit Wert; bei jungen Notierungen ohne vier Quartale SEC-Zahlen den Abstand zum
   Hoch seit dem ersten Handelstag und einen Satz, dass Umsatz, Marge und Bewertung noch fehlen (Owner 16.11.2026).
   **Europa (Owner 20.12.2026):** Deutsche und europäische Aktien stehen mit Börsensuffix im Feld `ticker` (`ALV.DE`, `SAP.DE`, `NESN.SW`).
   `snapshot.mjs` friert sie über `core/europe-stock-brief.js` ein: Kurs in Euro (Screener-Europa-Universum, EZB-Kurs je Tag aus dem
   Datenzweig wie die Aktienseite; das Skript holt `data/live` flach, `VU_FX_OHNE_ABRUF=1` schaltet das ab), Geschäftszahlen von Fiscal.ai,
   Vergleich mit dem DAX über den ETF-Proxy EXS1 (`discover/data/europe/benchmark/dax.json`, dieselbe Rechnung und Reihe wie die
   Aktienseite, „Gegenüber dem DAX … in 12 Monaten“). Nur solange `dax.json` fehlt: DAX-Werte bzw. nationaler Leitindex als gleich
   gewichteter Durchschnitt, ausdrücklich nicht der Indexstand. Die Datenbox zeigt Euro und schreibt, was fehlt. Themenkandidaten für Europa:
   `node products/insights/themen.mjs --europa` (DAX und MDAX zuerst). **Rotation (21.12.2026):** etwa jeder dritte Artikel betrifft eine deutsche oder europäische Aktie: `node products/insights/themen.mjs --rotation` meldet einen Europa-Lauf, wenn keiner der letzten zwei Artikel (Datum und Uhrzeit) eine Europa-Aktie hatte (`products/insights/rotation.mjs`, Skill `insights-tageslauf` Schritt 2). App-Screens (`screens.mjs`) nimmt der Lauf für Europa nur auf, wenn die Aktienseite die Aktie zeigt; sonst bleibt der Artikel ohne App-Screens dieser Aktie (IN-7). **Folgeaufgabe (Owner 21.12.2026):** Diese Ausnahme gilt nur als Übergang. Sobald `/aktie/` Europa-Aktien zeigt, bekommen Europa-Artikel App-Screens wie US-Artikel: Ausnahme in `screens.mjs` und in Test IN-7 (`products/insights/tests/insights.test.mjs`) entfernen.
4. **Bilder mit Bezug statt Symbolbild** (Owner 09.11.2026): offizielles Pressematerial des Unternehmens oder Produkts
   (Pressefotos, Artwork, Screenshots aus Presseseiten) mit Bildnachweis `quelle` („Bild: Rockstar Games“), sonst eigene
   App-Screens; KI-Bilder nur, wenn es nichts Echtes gibt (`ki: true`, Hinweis „KI-Bild“). Keine Fotos von Privatpersonen.
   Aufmacher 16:9 (1600 × 900), im Text `"bild"` je Abschnitt, Porträts mit `"stil": "portrait"`.
5. Bauen: `node products/insights/build.mjs`; Prüfung: `node --test "products/insights/tests/*.test.mjs"` (aktuell gebaut,
   Pflichtfelder, Bildnachweise, Quellen, Wortwahl, JSON-LD, Magazin-Dateien, Übersicht/Feed/Sitemap vollständig).
   Der Bau legt je JPEG-Bild Verkleinerungen auf 320 und 800 px unter `insights/img/v/` an (ImageMagick `convert`, IN-30);
   sie gehören in denselben Commit. Die Übersicht lädt so auf dem Handy rund 0,9 statt 5,2 MB.
6. Owner sieht es sich live an; Korrekturen kommen als eigener kleiner PR. Kein KI-Hinweis am Text (Owner 10.11.2026):
   der Owner liest jeden Artikel und trägt die redaktionelle Verantwortung; KI-Bilder behalten „KI-Bild“.

**Zwei Adressen, ein Text (Owner 23.11.2026).** Die Artikel stehen zusätzlich als eigene Seite auf der Website:
`www.visionuniverse.de/news/<slug>/`, lesbar ohne App, ohne Konto und ohne Abo. Grund: `research.visionuniverse.de` ist der
Bereich der App; wer sie nicht nutzt, soll die News trotzdem im Browser lesen können. Erzeuger ist
`scripts/website/www-artikel.mjs`, aufgerufen von `scripts/website/www-news.mjs` (und damit von jedem
`node products/insights/build.mjs`): aus derselben Artikeldatei entsteht eine Seite im Website-Design, mit Kopf und Fuß aus
`landing/news/index.html`, Diagrammen, Kurskasten (dieselben eingefrorenen Zahlen), Quellen und Pflichthinweis. Jedes Bild
wird nach `landing/web/img/news/` kopiert; www lädt nichts von anderen Adressen. Die Übersicht auf www und die Startseite
verlinken auf diese Seiten, nicht mehr in die App; in der Seite führen zwei Schaltflächen zur App. `landing/scripts/build.mjs`
nimmt die Seiten in den Cloudflare-Bau und in die Sitemap auf (`newsArtikelPages()`). Geprüft in IN-21.
Bilder auf dem iPhone (Owner 23.11.2026): Aufmacher stehen in beiden Fassungen im Querformat, auf schmalen Bildschirmen
16:9 oben statt auf Hochformat gezoomt (`insights/insights.css`); Artikelbilder auf www ohne feste Höhe (IN-21); jedes
Stylesheet und Skript unter `landing/web/` mit Versionsstempel, damit kein Gerät eine alte Fassung behält
(`landing/tests/build.test.mjs`).
Offener Punkt: Artikeltext steht damit unter zwei Adressen. Beide Seiten zeigen derzeit auf sich selbst (`canonical`);
soll www die führende Adresse für die Suche werden, bekommt die Research-Seite ein `canonical` auf
`www.visionuniverse.de/news/<slug>/` (eine Zeile in `products/insights/build.mjs#artikelSeite`).

**Tageslauf ohne Owner (ab 11.11.2026):** Zwei geplante Aufgaben wecken an jedem Werktag die dauerhafte Sitzung
„Insights-Tageslauf (dauerhaft)“: um 4:47 Uhr (Frühlauf, Artikel gegen 6 Uhr: Tagesthema aus der US-Sitzung des Vortags)
und um 10:47 Uhr (Mittagslauf, Artikel gegen 12 Uhr, vor der US-Eröffnung: Nebenwert oder Zukunftsthema). Die Sitzung
schreibt nach `.claude/skills/insights-tageslauf/SKILL.md` je Lauf einen Artikel, prüft und veröffentlicht bei grüner CI
selbst. Die Artikel erzählen die Geschichte hinter dem Kursausschlag, damit sie auch nach einer Gegenbewegung stimmen.
**Öffentlich:** `/insights/` liegt als einziger Bereich ohne Passwortmaske (`scripts/access-gate/build.mjs`,
`PUBLIC_PREFIXES`) und ist für Google freigegeben (`robots`-Meta, `NewsArticle`- und `BreadcrumbList`-JSON-LD,
`/robots.txt` mit Sitemap). **Google Search Console** (11.11.2026): Dienstkonto `search-console` im Google-Cloud-Projekt
„Vision Universe“, Nutzer der Domain-Property `visionuniverse.de`, Schlüssel im Secret `GSC_SERVICE_ACCOUNT_JSON`.
`content.yml` (Teil `search-console`, täglich 02:23 UTC, 03:23 Uhr Berlin) reicht die Sitemap ein, prüft die Indexierung der neuesten
Artikel und legt Klicks, Impressionen und Suchbegriffe intern in den Datenzweig (`seo/search-console/latest.json`);
der Tageslauf liest den Bericht vor der Themenwahl. **IndexNow** (11.11.2026, für Bing, Copilot, ChatGPT-Suche, Yandex u. a.): der Schlüssel liegt als `<schlüssel>.txt` im Wurzelverzeichnis; `pages-release.yml` vergleicht vor jedem Ausrollen die ausgelieferte mit der neuen Insights-Sitemap und meldet neue oder geänderte Adressen danach an api.indexnow.org (`products/insights/indexnow.mjs`, Job `indexnow`; Fehler sind nur Warnungen, kein eigener Zeitplan). Solche
Artikel tragen `"pruefung": "automatisch"` (intern: strengere Prüfregeln, z. B. drei Quellen) und erscheinen wie alle
Artikel unter „Redaktion Vision Universe“, ohne KI-Hinweis (Owner-Entscheidung 10.11.2026: der Owner liest jeden
Artikel nach, meldet Korrekturen und trägt die redaktionelle Verantwortung). Bilder nach dem Skill (Pressematerial,
Firmenwebsite, KI-Bild mit „KI-Bild“); App-Screens nie als Aufmacher (Owner 07.12.2026, Test IN-20). Lieber kein Artikel
als ein schlechter: ohne drei Quellen, bei roten Tests oder heiklen Themen bricht der Lauf ab und meldet nur.
Pausieren oder ändern: in der App unter den geplanten Aufgaben („Insights-Tageslauf“).

**Heft online stellen:** `python3 products/insights/heft_veroeffentlichen.py docs/publishing/ausgaben/<ordner> <NN>`
(PDF, verkleinerte Seitenbilder, Cover nach `insights/magazin/nr-<NN>/`), dann Eintrag mit Titel, Unterzeile und Inhalt in
`products/insights/magazin.json` (neueste zuerst) und bauen.

**Aktienreport** (ab 12.11.2026, Nr. 01 Take-Two): gebaut mit dem Heft-System wie das Magazin, ein Ordner je Report unter
`docs/publishing/reports/<ordner>/` (`ausgabe.json` mit `"reihe": "Aktienreport"` und `"pdf"`, `seiten/`, `fakten.json`,
`img/`, Datenschnappschuss `data.js` aus dem eigenen `daten.mjs`). Bilder: offizielles Pressematerial (bei GTA VI die
Downloads unter rockstargames.com/VI, „Media & Artwork“) mit Bildnachweis, App-Ansichten über `products/insights/screens.mjs`.
Bauen mit `node docs/publishing/system/build.mjs <ordner> --scale 2 --vorschau --out <tmp>`, PDF nach `<ordner>/pdf/`, dann
`python3 products/insights/report_veroeffentlichen.py <ordner> <id>` (PDF, Seitenbilder und Cover nach
`insights/reports/<id>/`, öffentlich wie alles unter `/insights/`), Eintrag mit Kurzfassung in `products/insights/reports.json`,
`node products/insights/build.mjs`. `pdf/` und `vorschau/` im Report-Ordner werden nicht eingecheckt (die Online-Fassung
enthält das PDF). Ein Report nennt kein Kursziel; Bullen- und Bärenfall stehen immer nebeneinander, mit Beobachtungspunkten.
Serienregeln nach der Prüfung von Nr. 01 (12.11.2026): jede Kennzahl mit Zeitraum, Stichtag, Einheit, Definition und Quelle
(GAAP, bereinigt, TTM, Prognose sichtbar); Bewertung neben dem Marktmedian auch gegen die eigene Geschichte und andere Werte
der Branche; Kursvergleiche um Ereignisse als „beschreibend, keine Ereignisstudie“ kennzeichnen; Kursverläufe als Index statt
in Dollar (Tiingo-Kursniveaus nicht weitergeben); wörtliche Zitate nur mit geprüftem Wortlaut, sonst Paraphrase; eigene
Quellenseite mit Titeln und Links (Fußzeilen verweisen darauf), Inhaltsverzeichnis im PDF verlinkt (`#seite-<id>`); die
App-Seite heißt „Eigenwerbung“; Geschäftsmodell und finanzielle Kernaussage früh. Gestaltung (Owner 12.11.2026): Titel ohne Börsenkürzel, mit großem Aufhänger (z. B. „GTA VI“-Button) und
Themen-Buttons; Seite 2 ein Inhaltsverzeichnis mit Bildern in verschiedenen Größen; Seite 3 nur Zahlen („auf einen Blick“),
Zahlen und Fließtext sonst nicht mischen; Platz ausnutzen; nie helle Schrift auf Neongrün; letzte Seite ein großes
Vision-Universe-Werbebild mit nur www.visionuniverse.de. Das Prüftor meldet helle Schrift auf Grün als Fehler und
Weißraum über 20 mm vor der Fußzeile als Hinweis (`"weissraum": false` je Seite schaltet ab). Interessenkonflikte stehen allgemein im Impressum (Owner 14.11.2026: Herausgeber und Beteiligte können Aktien der besprochenen Unternehmen halten), nicht je Report einzeln. Bilder: offizielles Pressematerial auch ohne ausdrückliche Lizenz (Owner-Entscheidung 14.11.2026). Offen für die Anwaltsprüfung der Vorlage:
Einordnung nach MAR/DelVO 2016/958, konkrete Angaben zu Interessenkonflikten, Bildrechte (Pressematerial), Weitergabe von Kursdaten.

Regeln wie im Heft (Abschnitt 6). Zusätzlich: Privatpersonen, gegen die nur Vorwürfe bestehen, werden nicht namentlich
genannt; Vorwürfe stehen im Konjunktiv mit Quelle, die Gegenseite kommt zu Wort.

**Darstellung (App-Konzept 2, Prototyp `#news`, Owner 15.11.2026: „1:1 wie im Prototyp“):** `/insights/` ist der Bildschirm „News“
im Dock. Oben der neueste Artikel randlos als Titelbild (470 px, Rubrik, Titel, Aktien mit Tagesbewegung, Lesezeit), darunter die
Reiter im Inhalt (Heute · Magazin · Kurz erklärt · Reports), drei Artikelzeilen, die Kachel des Aktienmagazins mit Lesefortschritt,
„Kurz erklärt in 30 Sekunden“ (Erklärvideos aus `willkommen/config/stories.json`), „Zu deinen Aktien“ (nur mit Watchlist),
Aktienreports, danach alle weiteren Artikel. Artikel, Heft und Report tragen dieselben Reiter; der Artikel beginnt mit demselben
Titelbild. Alles schreibt `products/insights/build.mjs` als fertiges HTML (ohne JavaScript lesbar); `insights/news.js` ergänzt nur
Tagesbewegung (`quant/engines/published-close.js#dayChange`), „heute“, Watchlist-Artikel, Lesefortschritt und das Video-Fenster.
Adressen, Kopfangaben, Feed, Sitemap und `artikel.json` bleiben unverändert, der Tageslauf baut mit demselben Befehl
(neue Erklärvideos in `stories.json` brauchen einen Neubau). `/news/` (unter „Weitere Produkte“) zeigt seit 25.12.2026
(Owner) nur eigene Texte, die neuesten Insights-Artikel und das Marktbriefing; der Newsticker mit Meldungen fremder Anbieter ist abgeschaltet.

## 9. Suche: Plan für die Freischaltung der ganzen Website

**Stand 23.11.2026: www.visionuniverse.de ist für Suchmaschinen freigegeben** (Owner-Entscheidung). Der Schalter ist
`landing/publication.json` (`"main": "production"`; zurück auf noindex mit `"preview"`): der Cloudflare-Bau des Zweigs `main`
liefert damit `index, follow`, eine erlaubende `robots.txt` (alle Such- und KI-Crawler), `/sitemap.xml` und kein
`X-Robots-Tag`; Vorschau-Zweige bleiben gesperrt, der Datenschutz-Gate bleibt. Der Bau ergänzt je Seite strukturierte
Daten aus den eigenen Angaben der Seite (`landing/scripts/seo.mjs`: Startseite `Organization`, `WebSite`, `FAQPage` aus
dem Fragenblock; `/app/` `WebApplication`; übrige Seiten `WebPage` mit `BreadcrumbList`) und `/llms.txt`. Produkt-Titel
tragen den Satz aus dem Menü („Quant: Das Zeugnis jeder Aktie“). Täglich 02:23 UTC (`content.yml`, Teil `search-console`)
reicht die Search Console beide Sitemaps ein, prüft die Indexierung der www-Seiten und wertet Klicks und Suchbegriffe
für www getrennt aus (`www` im Bericht); danach meldet IndexNow jede www-Seite, deren Text sich geändert hat
(`indexnow.mjs www`, Fingerabdrücke im Bericht unter `indexnowWww`). `research.visionuniverse.de` bleibt bis auf
`/insights/` hinter der Passwortmaske.

**Ratgeber** (Konzept und Freigabe Owner 23.11.2026): `www.visionuniverse.de/ratgeber/` mit sechs Themenwelten
(`/ratgeber/thema/<welt>/`) und Artikeln unter `/ratgeber/<slug>/`. Quelle: `landing/ratgeber-inhalt/` (`welten.json` mit dem
Themenplan von 31 Artikeln, `artikel/<slug>.json`, `daten.json` mit eingefrorenen Beispielwerten aus `discover/data`, neu
einfrieren mit `node landing/scripts/ratgeber-daten.mjs`). Der Cloudflare-Bau erzeugt die Seiten (`landing/scripts/ratgeber.mjs`,
Kopf und Fuß aus `landing/news/index.html`), den Startseiten-Balken (`<!--RATGEBER:balken-->` in `landing/index.html`),
Sitemap-Einträge mit Änderungsdatum und den Abschnitt in `llms.txt`. Jeder Artikel: Frage-Titel, „Kurz gesagt“-Absatz mit
Zahlen und Datum, Inhaltsverzeichnis, mindestens eine bedienbare Grafik (`web/ratgeber.js`, ohne JavaScript lesbar), App-Teil,
Häufige Fragen, Quellen, „Weiterlesen“; JSON-LD `Article`, `FAQPage`, `BreadcrumbList`. `landing/tests/ratgeber.test.mjs`
prüft Pflichtbausteine, Wortwahl, Beispielwerte (KGV = Kurs ÷ Gewinn je Aktie), Rechenregeln (Zulage §§ 84–86 EStG n. F.),
Links und Einbindung. Neuer Artikel: Datei unter `artikel/` anlegen, Eintrag im Themenplan steht schon (sonst ergänzen).
Stand 23.11.2026: alle 31 Artikel stehen. Bausteine neben den Grafiken (für lesbare Seiten statt Textwüste): `fakten`,
`check`, `icons`, `vergleich`, `zeitstrahl`, `schrittkarten`, `merke`. Überschriften ohne Silbentrennung; sehr lange
Einzelwörter bekommen in Kacheln eine kleinere Schrift. Die Kacheln folgen dem Startseiten-Layout (ganzes iPhone neben dem Text). Keine sichtbare Quellenliste mehr
(Owner 23.11.2026): Datum und Datenherkunft stehen in der kleinen Zeile unter jeder Grafik, `quellen` im Artikel bleibt
als interner Beleg. Indexverlauf (`index-chart`): Gesamtrendite der ETFs SPY, URTH, ACWI aus `vorsorge/data/series`,
eingefroren in `daten.json` (`indizes`). Vorschaubild zum Teilen je Seite: `assets/share/ratgeber*.jpg`, neu bauen mit
`node landing/scripts/share-images.mjs --nur-ratgeber` (Playwright lokal) nach jedem neuen oder umbenannten Artikel (Test RG-9). Alle übrigen Seiten von www haben ebenfalls ein eigenes Bild: Story-Seiten
über `share-images.mjs` (ohne Schalter), Rechtliches, Partner, Instagram und Newsletter über `--weitere` (Liste `WEITERE`),
News-Artikel über ihr Artikelbild, das Marktbriefing über `teilen.png`. Test SEO-6 prüft jede gebaute Seite.
Fotos im Ratgeber (Owner 24.11.2026, „visuell brutal stark“): `aufmacher` je Artikel sowie die Bausteine `foto` und `fotos`,
Dateien unter `landing/web/img/ratgeber/` (1600 px, offizielles Pressematerial mit Bildnachweis `quelle`, keine Privatpersonen;
Test RG-10). Junge Börsengänge zeigt `kursverlauf` aus `daten.json` (`serien`, `--serie SPCX`); weitere Aktien zum selben
Stichtag mit `--ergaenzen T1,T2`. Alte Report-Adressen mit Suchnachfrage (SpaceX, KI) leiten auf `spacex-aktie` und `ki-aktien` um.
Themenwelt „Indizes: Was steckt drin?“ (Owner 06.12.2026): zehn Seiten `/ratgeber/<index>-aktien/` (MSCI World, S&P 500,
Nasdaq 100, MSCI ACWI, MSCI EM, DAX, Euro Stoxx 50, Russell 2000, MSCI India, MSCI China) mit Top 10, Ländern, Branchen,
Änderungen zum Vorquartal und durchsuchbarer Liste der größten Aktien. Gemessen an je einem US-ETF, der den Index nachbildet
(SEC Form N-PORT, öffentlicher Teil, aus `vorsorge/data/holdings`); nur Aktien, gleiche Firmen zusammengefasst. Daten neu
einfrieren mit `node landing/scripts/indizes-daten.mjs` (schreibt `ratgeber-inhalt/indizes.json`), Texte in
`ratgeber-inhalt/indizes-texte.json`; die Seiten entstehen im Bau (`indexArtikel` in `landing/scripts/ratgeber.mjs`).
Keine Kurse auf diesen Seiten (Lizenz der Kursdaten für öffentliche Anzeige ungeprüft).

**Aktienreport im Web: Magnificent 7** (Owner 07.12.2026: wie der PDF-Report zu Take-Two, aber als Seite zum Durchklicken,
öffentlich, für Google). Startseite `/report/magnificent-7/` mit Vergleich der sieben (Rangliste je Kennzahl, Kursverlauf als
Index), je Firma `/report/magnificent-7/<slug>/` mit zwölf Kapiteln. Bau: `landing/scripts/report-mag7.mjs` (in `build.mjs`),
Inhalt `landing/report-inhalt/mag7/` (`start.json`, `<ticker>.json` mit Platzhaltern wie `{{NVDA.kgv|d1}}`), Zahlen
`daten.json` aus `node landing/scripts/mag7-daten.mjs` (Kennzahlen zum letzten gemeinsamen Handelstag wie im Ratgeber,
zehn Jahre SEC-Zahlen, KGV je Geschäftsjahr, 13F). Monatlich mit dem Ratgeber neu einfrieren; Quartalsfakten (8-K) von Hand.
Öffentlich seit 08.12.2026 (Owner: alle sieben, „direkt live“): `"oeffentlich": true` in `start.json` schaltet index/follow, Sitemap und den Hinweis auf `/report/` ein. Kapitel je Firma u. a. Steckbrief, Produkte (Reiter), Was auszeichnet, Wettbewerb, Wusstest du (Karten), Galerie, Zeitreise-Rechner; Übersicht mit Firmenlogos statt Fotos (Owner 08.12.2026; `logo-<slug>.svg` von Wikimedia Commons, gemeinfrei bzw. Wortmarke); Bilder unter `landing/web/img/report/mag7/` (Presse der Firmen oder Wikimedia Commons mit Urheber und Lizenz im Bildnachweis), Teilen-Bilder mit `node landing/scripts/share-images.mjs --nur-report`. Test `landing/tests/report-mag7.test.mjs`.

**Alte Shop-Adressen** (24.11.2026): Der frühere Shopify-Shop lief unter derselben Domain. Seine Adressen (`/pages/*`,
`/products/*`, `/collections/*`, `/blogs/*`, `/cart`, `/account`, `/search`) leitet `_redirects` dauerhaft (301) auf die
neuen Seiten um (`ALTE_SHOP_ADRESSEN` in `landing/scripts/build.mjs`); alle anderen unbekannten Adressen bekommen
`404.html` mit Status 404 statt still die Startseite. Sonst halten Bing und damit ChatGPT die alten Aktienreport-Seiten
für lebendig. Test `SEO-5`.

**Ratgeber aktuell halten** (Owner 07.12.2026: einmal im Monat). Ein geplanter Lauf am 2. jedes Monats (nachts) startet eine
Sitzung, die `node landing/scripts/ratgeber-aktualisieren.mjs --bericht <datei>` ausführt: Sie friert alle Beispielaktien
zum letzten Handelstag neu ein (`daten.json`), baut die Index-Seiten-Daten neu (`indizes.json`) und listet jede Textstelle,
deren Zahl sich ändert. Zahlen mit Stichtag stehen im Text nur als Platzhalter (`{{KO.kgv}}`, `{{MSFT.marge|pct0}}`,
`{{=50/MSFT.kurs|d2}}`, `{{stand}}`, `{{markt.kgvMedian}}`, `{{serie.SPCX.hoch}}`; Formate in `FORMATE` in
`landing/scripts/ratgeber.mjs`); Test RG-11 verbietet den Datenstand als festes Datum und prüft, dass jeder Platzhalter
sich füllen lässt. Aussagen ohne Zahl (Reihenfolgen, „wertvollste“, „niedriger als der Markt“) liest die Sitzung anhand
des Berichts gegen. Zeigt ein Artikel einen Fonds, dessen 13F-Stichtag älter ist als das letzte Quartal mit abgelaufener
Meldefrist, nennt der Bericht ihn als „13F veraltet“ und Test RG-13F schlägt an (Anlass: Pershing Square meldet seit Q2 2026
unter neuer SEC-Nummer). Was wann zu prüfen ist:

| Gruppe | Seiten | Quelle | Takt |
|---|---|---|---|
| Aktien-Beispiele | kgv, ki-aktien, marge, free-cashflow, verschuldung, marktkapitalisierung, eps, dividende, momentum, aktienanalyse, wie-viel-geld, was-ist-eine-aktie, aktiensplit, aktien-kaufen-anfaenger, charttechnik | `daten.json` (Discover, SEC) | monatlich, automatisch |
| Index-Seiten | zehn `*-aktien` (Themenwelt Indizes) | `indizes.json` (N-PORT) | monatlich, automatisch; neue Meldungen alle 1–3 Monate |
| Indexverlauf | etf, msci-world | `daten.json` → `indizes` (Vorsorge-Reihen) | monatlich, automatisch |
| SpaceX | spacex-aktie | Kursreihe automatisch; Quartalszahlen (8-K) von Hand | monatlich / nach jedem Quartalsbericht |
| 13F | 13f, warren-buffett | `daten.json` → `fonds` | quartalsweise (Meldefrist 45 Tage nach Quartalsende) |
| Recht und Förderung | altersvorsorgedepot, riester-was-tun, rentenluecke, altersvorsorge-etf | Gesetzesstand (BMF, Bundestag) | monatlich auf Änderungen prüfen |
| Steuerwerte | thesaurierend, etf-sparplan, dividende | Sparer-Pauschbetrag, Basiszins Vorabpauschale | jährlich im Januar |

Stand 11.11.2026: nur `/insights/` ist öffentlich und indexierbar (Sitemap, Search Console, IndexNow). Die Freischaltung
weiterer Bereiche entscheidet der Owner; dieser Plan sagt, was dafür technisch vorbereitet wird.

**Befund.** Die Bereichsseiten (`/quant/`, `/discover/`, `/hedgefonds/` …) sind leere Hüllen von 1–4 KB, der Inhalt entsteht
erst im Browser. Google rendert das verzögert, KI-Suchen (ChatGPT, Perplexity, Claude) lesen meist nur das rohe HTML und
sähen fast nichts. Aktienadressen wie `/aktie/NVDA` laufen über `404.html` und melden Suchmaschinen einen Fehler 404. Keine
Bereichsseite hat strukturierte Daten; `llms.txt` gibt es nicht.

**Schritte (je ein PR, in dieser Reihenfolge):**

1. **Statische Aktienseiten** `/aktie/<ticker>/` aus den vorhandenen Daten (größter Hebel: Suchen wie „Nvidia Aktie
   Kennzahlen“). Je Seite ein Fakten-Absatz oben (was das Unternehmen macht, drei bis fünf Kennzahlen mit Stand-Datum
   und Quelle, Wortwahl nach `docs/legal/WORTWAHL.md`), darunter der Sprung in die App. Start mit dem Discover-Umfang,
   später das Produktuniversum. Die bisherigen Links (`/aktie/NVDA?p=zahlen`) bleiben gültig.
2. **Sitemap-Index** `/sitemap.xml` aus `core/registry/modules.json` (nur `access: free`, Status LIVE/BETA, Route
   öffentlich) plus Insights- und Aktien-Sitemap; `robots.txt` zeigt auf den Index. IndexNow liest dann den Index statt
   nur die Insights-Sitemap, die Search Console reicht ihn ein.
3. **Titel, Beschreibung, strukturierte Daten je Bereich** (aus `products/<id>/module.json`, damit es nicht auseinanderläuft):
   | Bereich | Titelmuster | Strukturierte Daten |
   |---|---|---|
   | Startseite | „Vision Universe – Aktien verstehen mit Daten“ | `Organization`, `WebSite` |
   | Bereiche (Quant, Discover, Technical, Hedgefonds, Screener, Vorsorge, Academy) | „<Bereich>: <Nutzen in 5 Wörtern> · Vision Universe“ | `WebApplication` (Kategorie Finance), `BreadcrumbList` |
   | Aktienseiten | „<Name> Aktie (<Ticker>): Kennzahlen, Bewertung, Investoren“ | `WebPage` mit `about` = `Corporation` (`tickerSymbol`), `BreadcrumbList` |
   | Hedgefonds je Fonds | „<Fonds>: Depot und Käufe laut 13F“ | `WebPage`, `BreadcrumbList` |
   | Academy-Lektionen | Frage als Titel | `Article`, bei echten Fragen `FAQPage` |
   | Insights | wie heute | `NewsArticle`, `BreadcrumbList` |
   Jede Seite: genau ein `canonical`, `og:`-Bild, Beschreibung 120–155 Zeichen; ein Test prüft das je Bereich.
4. **Interne Verlinkung.** Artikel → statische Aktienseite; Aktienseite → neueste Artikel zum Ticker und verwandte Werte
   (gleiche Branche); Bereichsseiten mit Brotkrumen und einer Fußzeile zu allen öffentlichen Bereichen. Keine Seite ohne
   eingehenden Link (Test über die Sitemap).
5. **Auswertung je Suchbegriff.** `search-console.mjs` von Insights auf die ganze Property erweitern: je Bereich und
   Begriff Klicks, Impressionen, Position; daraus zwei Listen für die Tagesarbeit: viele Impressionen bei schwacher
   Klickrate (Titel verbessern) und Position 8–20 (Seite ausbauen). Optional Bing Webmaster Tools (Owner meldet sich
   einmal an und übernimmt die Domain aus der Search Console).
6. **KI-Suche.**
   - Bing/IndexNow: läuft für Insights; mit Schritt 2 für alle Seiten. ChatGPT-Suche und Copilot stützen sich auf Bing.
   - Fakten-Absätze: der erste Absatz jeder Seite beantwortet die Frage allein (Wer, Was, Zahl, Datum, Quelle), ohne
     Klick und ohne JavaScript lesbar.
   - `robots.txt`: Such-Crawler zulassen (`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Bingbot`, `Googlebot`).
     Ob Trainings-Crawler (`GPTBot`, `ClaudeBot`, `CCBot`, `Google-Extended`) ausgeschlossen werden, entscheidet der
     Owner mit der Freischaltung; Empfehlung: zulassen, weil Bekanntheit in KI-Antworten das Ziel ist.
   - `llms.txt`: geringer Nutzen (keine große Suche nutzt sie verbindlich), aber billig. Mit Schritt 2 aus derselben
     Liste erzeugen (Bereiche mit einem Satz, neueste Artikel), nicht von Hand pflegen.
7. **Nicht öffentlich** bleiben: `/konto/`, `/mein-dashboard/`, `/status/`, `/social/`, `/company-intelligence/`, alles mit
   `access: intern`; `/preise/` erst nach der rechtlichen Abnahme (`docs/accounts/RECHTLICHE_ABNAHME.md`).

**Freischaltung selbst** (Owner-Entscheidung, danach ein PR): weitere Präfixe in `PUBLIC_PREFIXES`
(`scripts/access-gate/build.mjs`), `robots`-Meta der freigegebenen Seiten auf `index`; IndexNow und Search Console melden
die neuen Adressen beim nächsten Ausrollen von selbst.

## 10. Marktbriefing: Konzept

Stand 21.11.2026, Konzept nach einem Muster vom 20.11.2026 (12 Karten 1080×1350, noch nicht im Repo).
Ziel: nach jedem US-Handelstag ein Briefing aus Grafikkarten, das ohne Handarbeit entsteht und an drei Stellen
verwertet wird: Seite im News-Bereich, Instagram-Karussell und Reel oder Video (Reel-Pipeline, `docs/studio/README.md`).

**Grundsatz:** Format wie eine Börsensendung, Inhalte aus eigenen Daten und Primärquellen. Kein Thema, keine Zahl und
keine Grafik wird aus anderen Sendungen, YouTube-Kanälen oder X-Konten übernommen.

**Drei Kartenarten**

| Art | Herkunft | Beispiele aus dem Muster |
|---|---|---|
| Markt | eigene Daten (`marketPulse`, Intraday, Movers, Renditen, Rohstoffe, Krypto) | Indizes über ETF-Proxies, Tagesverlauf, Anleihen, größte Anstiege und Rückgänge |
| Eigene Auswertung | feste Rechenregeln über eigene Zeitreihen und SEC-Daten | Häufung von Tagen mit −5 % seit 2008, Marktbreite, KGV am Hoch gegen heute, Investitionen der Hyperscaler gegen operativen Cashflow (95 % gegen 26 % im Jahr 2015) |
| Angabe Dritter | Primärquellen oder seriöse Medien, auf das Original zurückverfolgt | Reuters (Nvidia/SEC), BofA-Fondsmanager-Umfrage, CME FedWatch, Konjunkturdaten |

Ziel: mindestens die Hälfte der Karten sind Markt oder eigene Auswertung. Jede Karte trägt oben „Eigene Auswertung“ oder
„Angabe Dritter“ und unten Quelle mit Datum.

**Quellenregeln**
- Feste Quellenliste: Notenbanken, Statistikämter, SEC-Filings, Nachrichtenagenturen, öffentliches Research von Herausgebern
  (FactSet Insight, Check Point und ähnliche); Bank-Research nur über seriöse Medien. Keine YouTuber, keine X-Konten als Quelle.
- Jede Grafik wird mit unseren Vorlagen neu gezeichnet, nie ein Screenshot.
- Höchstens zwei Karten je Quelle und Briefing.
- Eine Zahl, die nur eine einzige Sekundärquelle ohne genannten Datenanbieter nennt, wird nicht verwendet.
- Darstellung (Owner 22.11.2026): keine Quellenzeile unter Grafiken oder auf Karten; alle Quellen gesammelt am Seitenende
  unter „Quellen und Hinweise“ (zugeklappt), auf Social in der Caption. Angaben Dritter tragen den Herausgeber im Etikett.
  Der Anbieter der Kursdaten wird öffentlich nirgends genannt (Test MB-4).
- Wortwahl nach `docs/legal/WORTWAHL.md`: „Größte Anstiege/Rückgänge“, keine eigene Prognose; Kursziele von Banken nur als
  Angabe Dritter mit dem Zusatz „keine Prognose von Vision Universe“.

**Frischeregeln (Owner 21.11.2026: tagesaktuell; 2–3 Tage nur für das erste Muster)**
- Markt und eigene Auswertung: nur aus der jüngsten Handelssitzung. Hängt eine Datenart hinter ihrer Frische in
  `core/registry/domains.json`, entsteht kein Briefing, sondern ein Alarm.
- Handelsfreie Tage (26.12.2026): Meldet der Market Pulse eine Sitzung an einem Wochenende oder US-Feiertag
  (`quant/config/market-calendar.json`, XNYS, über `core/day-view.js`), entsteht keine Ausgabe; der Erzeuger entfernt
  Ausgaben handelsfreier Tage und stellt `latest.json` auf die letzte echte Sitzung (Test MB-25).
- Angabe Dritter: veröffentlicht am Handelstag selbst (bis zum Erzeugen des Briefings); der Zeitraum der Daten steht in
  der Quellenzeile. Monatliche Berichte (Umfragen, Cyberlage) und Konjunkturdaten laufen genau an ihrem Erscheinungstag.
- SEC-Fundamentaldaten: jüngste Meldung; ist ein Quartal gemeldet, aber noch nicht bei der SEC, sagt die Karte das.
- Im Muster fielen schon nach der vorläufigen 3-Tage-Regel drei Karten heraus: FactSet-Bewertung (Stand 05.11.), Goldman-Hedgefondsdaten
  (bis 06.11.), Check-Point-Ransomware (veröffentlicht 11.11.).

**Tägliche Quellen:** Kurse, Intraday und Movers aus Tiingo (Abendlauf 22:30 UTC), Marktbreite aus dem Faktorlauf
(gegen 23:40 UTC), Renditen aus US Treasury und Bundesbank, SEC-Fundamentaldaten aus dem täglichen EDGAR-Lauf. Themen
Dritter liefert ein täglicher Recherchelauf nach US-Handelsschluss, aufgebaut wie der Insights-Tageslauf (Skill
`insights-tageslauf`): Nachrichtenagenturen, Fed und Statistikämter am Erscheinungstag, Unternehmensmeldungen, Research-Herausgeber.

**Zeitpunkt:** Tagesschlüsse liegen ab 22:30 UTC vor; das Briefing entsteht danach oder morgens als Rückblick. Eine
Opening Bell zum US-Handelsbeginn braucht schnellere Kursdaten als die heutigen (Intraday stündlich, IEX verzögert).

**Bekannte Lücken:** echte Indexstände (heute ETF-Proxies), Sektor-ETFs für eine Heatmap, VIX, Zahlen- und
Wirtschaftskalender (FMP-Endpunkte geprüft in `scripts/market/probe-free-sources.mjs`).

**Generator (Stand 21.11.2026)**
- Engine `products/news/briefing/engine.js` (Kartenregeln, Frische, Prüfung der Themen Dritter), Darstellung
  `products/news/briefing/render.js` (jede Karte ein SVG 1080×1350), Build `products/news/briefing/build.mjs`, Tests
  `products/news/tests/marktbriefing.test.mjs`.
- Lauf: `content.yml` Teil `marktbriefing`, Di–Sa in drei Versuchen um 02:20, 04:20 und 07:20 UTC über den Wecker (nach Market Pulse und Technical-Screener; 23:50 war zu früh, 24.11.2026). Der erste Versuch mit frischen Daten schreibt, spätere überspringen (`--skip-if-current`); fehlen die Daten, bleibt ein früher Versuch grün, erst der letzte wird rot und öffnet ein Issue `[marktbriefing]` (Label `pipeline-alarm`). Anlass 25.11.2026: der Kurs-Lauf hing im Abgleich der dauerhaften Ablage und veröffentlichte nichts; dieser Schritt hat seitdem 30 Minuten Zeitlimit und hält die Veröffentlichung nicht mehr auf (`core/registry/schedule.json`), intern im
  Datenzweig (`news/marktbriefing/`, Datenart `marktbriefing`; Research-Seite `/news/marktbriefing/` bleibt `noindex`).
- Themen Dritter und Termine liest der Build aus `products/news/radar/<sitzung>.json` (im Code-Zweig, weil `news/marktbriefing/` dem Datenzweig gehört) (`items[]` mit title, publisher, source,
  published, url, optional sub, quote, columns, bars, stats; optional `editorial` mit eigenem Titel der Titelkarte).
  Die Engine verwirft, was nicht vom Handelstag ist, nicht aus der Quellenliste kommt oder keine URL hat.
  `publisher` muss wörtlich in `THIRD_SOURCES` stehen; Portale wie Yahoo Finance, Zacks oder Benzinga zählen nicht (bei Agenturmeldungen den Herausgeber nennen, z. B. Reuters). Test MB-3b prüft jede Radar-Datei ab 21.12.2026, damit keine Karte mehr still verworfen wird (am 18.12.2026 fielen so alle vier Karten weg).
- Ausblick (Owner 22.11.2026): `agenda[]` in derselben Radar-Datei, je Termin `date`, `kind` (`zahlen`, `daten`, `notenbank`,
  `dividende`, `markt`), `label`, optional `time` (deutsche Zeit) und `sub`, Pflicht `source` und `url` (https; Primärquelle
  bevorzugt: Unternehmen, BEA/BLS/Conference Board, Notenbank). Die Engine nimmt nur Werktage 1 bis 7 Kalendertage nach dem
  Handelstag, höchstens 4 Tage und 12 Termine; Verworfenes steht mit Grund in `dropped`. Daraus entstehen die letzte Karte
  „Die nächsten Tage“, die Szene `#ausblick` und der Satz „Als Nächstes: …“ in der Kurzfassung. Ohne `agenda` keine Karte.
  Termine sind Angaben der Unternehmen und Behörden, keine Erwartung von Vision Universe.
- Wechselnde Themen (Owner 23.11.2026: „nicht immer gleich aussehen“): `products/news/briefing/topics.js` wählt je Ausgabe
  bis zu drei Themen aus einem Vorrat (RSI unter 30, RSI über 70, Momentum mit neuen Hochs, neue Jahrestiefs, Golden/Death
  Cross, Wechsel über/unter die 200-Tage-Linie, ungewöhnliches Volumen), Rahmen S&P 500, Daten aus
  `technical/data/screener-v1.json` (nur vom Handelstag). Jedes Thema rechnet, wie auffällig es heute ist; Themen der letzten
  zwei Ausgaben bekommen einen Abschlag (Rotation, gelesen aus dem Archiv im Datenzweig), je Familie (schwach, stark, Trend,
  Volumen) höchstens ein Thema. Gezeigtes und Verworfenes steht in `topics` der Ausgabe. Wortwahl beschreibend, jedes Thema
  erklärt seinen Fachbegriff und sagt, dass es keine Empfehlung ist. Weitere Themen kommen als Eintrag in `POOL` dazu.
- Instagram-Karussell (Owner 23.11.2026): `node products/news/briefing/social.mjs <briefing.json> <ordner> --ausgabe landing/marktbriefing/<sitzung>` schreibt bis zu sechs Slides (Hook je Thema, Thema des Tages, Bewertung, Marktbreite, Ausblick, Schluss mit echten Bildschirmen) und `caption.txt`. Kein Kleingedrucktes auf den Slides; Quellen und Hinweis in der Caption. Veröffentlichung nur über das Approval Center.
- Karussell und Video: `node products/news/briefing/export-png.mjs <briefing.json> <ordner>` schreibt die Karten als PNG.
- Die Investitionskarte erscheint nur, wenn ein Hyperscaler in den letzten 3 Tagen neue Zahlen bei der SEC gemeldet hat.

**Website www.visionuniverse.de/marktbriefing/ (Owner 22.11.2026)**
- `/marktbriefing/` ist die Produktseite, visuell und allgemein (Owner 22.11.2026: App zuerst, PDF bleibt, wenig Text):
  Kopf mit einem Fächer echter Handy-Bildschirme der neuesten Ausgabe (`bildschirm-NN.jpg` aus `screens.mjs`; Owner 22.11.2026:
  kein dunkles Handy-Mockup, es soll wie das Marktbriefing selbst aussehen), darunter ein Story-Block (ein Bildschirm mit
  durchlaufenden Szenen, Text mit Icons) und ein eigener PDF-Block mit aufklappendem Heft wie bei
  Magazin und Aktienreport (`.m3` aus `landing/web/site.css`; Titelblatt und Innenseiten `seite-02.png` bis `seite-04.png`
  aus `pdf.mjs`), schwarzes Zahlenband „Aus Millionen
  Datenpunkten. Weltweit.“ (6 Mio. Kursdaten, 5.200+ US-Aktien je Börsentag, 5.277 Firmenbilanzen der SEC, 119 Hedgefonds aus
  13F-Meldungen; gezählt am 22.11.2026, abgerundet) mit Quellenarten, Kartenleiste aller Karten der neuesten Ausgabe, Kapitel als Kacheln, alle Ausgaben. Bilder, PDF und „Neueste Ausgabe“ wechseln mit jeder
  Veröffentlichung; der Text bleibt allgemein. Banken werden nicht beim Namen genannt (keine Partnerschaft andeuten).
- Jede Ausgabe steht unter `/marktbriefing/<sitzung>/` im Szenen-Format (eine Aussage je Bildschirm, Kapitelliste am
  Desktop, Karten als Story) mit eigenem PDF (`marktbriefing-<sitzung>.pdf`), Titelbild, Vorschaubild und Karten-Bildern.
  Erzeugt von `products/news/briefing/www.js` (`page`, `productPage`); Verhalten `landing/marktbriefing/mb.js`, Stil `mb.css`
  (CSP der Website: kein Inline-Skript). Kopf, Menü und Fuß kommen aus `landing/news/index.html`.
- Archiv (Owner 23.11.2026): `/marktbriefing/#archiv` zeigt jede Ausgabe als Kachel (Teilen-Bild, Datum, Schlagzeile, nach Monat); je Ausgabe schreibt der Generator `ausgabe.json`. Jede Ausgabe bleibt unter `/marktbriefing/<sitzung>/` erreichbar; „← Alle Ausgaben“ führt ins Archiv. Produktseite, Teilen-Bild, Startseiten-Leiste und App-Story wechseln mit jeder Veröffentlichung von selbst.
- Teilen-Vorschau (Owner 23.11.2026, WhatsApp): je Ausgabe `teilen.png` 1200×630 (`screens.mjs#writeShare`: Titel, Datum, Index-Chips, drei echte Bildschirme) als `og:image` und `twitter:image` von Ausgabe und Produktseite.
- Für Suche und KI-Suche steht alles im HTML: Kurzfassung „Das Wichtigste in Kürze“ (`engine.js#summary`), JSON-LD
  (`NewsArticle` und `BreadcrumbList` je Ausgabe, `CollectionPage` auf der Produktseite), Sitemap über
  `landing/scripts/build.mjs` (`marktbriefingPages`).
- PDF im Stil des Aktienreports (`products/news/briefing/pdf.mjs`): Titelblatt „MARKTBRIEFING“, Zahlen auf einen Blick,
  Kurzfassung mit Inhalt, je Karte eine Seite, Quellen, Rückseite. Aufwand: ein Chromium-Lauf (rund 2 Minuten mit Installation),
  rund 1,5 MB je Ausgabe im Repo.
- Veröffentlichung nur auf Auslösung (Owner 22.11.2026: ob täglich, ist noch offen): `content.yml` Teil `marktbriefing` mit
  `website=ja` baut Seite, PDF und Bilder und committet `landing/marktbriefing` und den Startseiten-Teaser nach `main`;
  Cloudflare Pages baut www daraus. Der Zeitplan (Di–Sa 02:20, 04:20, 07:20 UTC) rechnet das Briefing nur intern in den Datenzweig.
  Seiten und PDF versprechen kein tägliches Erscheinen.
- Startseiten-Teaser in der Region `<!--MB:teaser-->` (eigene Zeile über den Insights-Kacheln), verlinkt die Produktseite;
  Menüpunkt „Marktbriefing“ auf allen Seiten.
- App (Owner 22.11.2026): erster Story-Kreis „Briefing“ auf Home (`/willkommen/`) mit allen Szenen der neuesten Ausgabe als
  Bilder (`bildschirm-NN.jpg` und `bildschirme.json` aus `screens.mjs`; ohne die Schluss-Szene). Der Generator schreibt
  `willkommen/config/marktbriefing.json` (Schema `vu-marktbriefing-app-1`); `willkommen/app.js#validBriefing` zeigt nur Bilder
  und Links unter `www.visionuniverse.de/marktbriefing/<sitzung>/`. „Ganzes Briefing“ öffnet die Ausgabe auf www. Im Menü
  steht „Marktbriefing“ unter Insights (`products/insights/module.json`) und führt über `/insights/marktbriefing/` (Weiterleitung) auf `/willkommen/#marktbriefing`, das die
  Story direkt öffnet. Wirkt ohne neuen App-Build.
- Karten folgen der Hausregel: Plus neongrün, Minus in Schriftfarbe, kein Rot. Icons (Linien, `render.js#ICONS`, eine Quelle
  für Karten und Seite) stehen an Kurzfassung, Überschriften, Etiketten und Terminen, damit die Szenen weniger nach Text aussehen.

**Ausbau in Ergebnissen (je ein PR)**
1. Generator für Markt- und eigene Auswertungskarten aus den Repo-Artefakten, mit Frischeprüfung, als Seite im News-Bereich (erledigt, siehe oben).
2. Themen-Radar für Angaben Dritter: täglicher Rechercheauftrag über die Quellenliste, Prüfung von Datum und Original,
   Ergebnis als Daten-Datei, die der Generator liest.
3. Karussell und Reel jeden Abend ins Approval Center (Veröffentlichung nur nach Freigabe, wie bei Reels).
4. Lücken schließen: Sektor-ETFs, VIX; Ausblick-Termine automatisch aus den Quellen (bisher von Hand recherchiert).


### 10.1 Recherche-Lauf (Owner-Freigabe 25.11.2026, ab 26.11.2026)

Ziel: Das Marktbriefing liegt Di–Sa spätestens um 06:00 Uhr deutscher Zeit (05:00 UTC, Winterzeit) fertig auf www, mit
externen Inhalten und einem Aufbau, der sich nach dem Tag richtet. Der Lauf verbraucht je Werktag Claude-Guthaben (Owner-Freigabe).

- **Takt:** Geplante Aufgabe Di–Sa 03:05 UTC (in der Marktbriefing-Sitzung). Vorher müssen Kurse, Market Pulse und das
  interne Briefing der Sitzung stehen (Kurs-Lauf ~00:00, Neustart 00:35, Pulse 00:20/03:20, Briefing 02:20). Fehlt der
  Pulse der Sitzung, `multi-asset-data.yml` einmal per Dispatch starten.
- **Kein Handelstag** (Wochenende, US-Feiertag wie Thanksgiving): keine neue Ausgabe, nichts veröffentlichen.
- **Quellen** (`engine.js#THIRD_SOURCES`): Nachrichtenhäuser (CNBC, Bloomberg, Reuters, AP, dpa, Handelsblatt, WSJ, FT,
  Barron's, MarketWatch), Notenbanken und Statistikämter (Fed, EZB, Bundesbank, BEA, BLS, Census, Destatis, Eurostat,
  Treasury, FRED, EIA, IEA, OPEC, ifo, ZEW, IWF, OECD), öffentliche Research-Notizen großer Banken und Häuser (Goldman Sachs,
  JPMorgan, Morgan Stanley, Bank of America, Citi, UBS, Deutsche Bank, Commerzbank, Barclays, BlackRock, Apollo, Wells Fargo,
  Bloomberg Economics) und X (Beitrag mit Link, Konto im Feld `source`). Jede Zahl gegen eine zweite Quelle oder die eigenen
  Daten prüfen; was nur eine Quelle nennt, fällt weg.
- **Formate je Angabe** in `products/news/radar/<sitzung>.json` → `items[]` (Pflicht: `title`, `publisher`, `source`,
  `published`, `url`): `quote` + `speaker` (Bank-, Researchhaus- oder X-Stimme, höchstens zwei Sätze, wörtlich, übersetzt
  gekennzeichnet), `line` (`{label, unit, digits, points:[[datum, wert]]}`, Makro-Reihe aus den Originaldaten, z. B. FRED),
  `bars` (`{unit, rows:[{label, value}]}`), `compare` (`{label, rebase, series:[{label, points}, {label, points}]}`), `stats` (`[{label, value, unit, sub}]`), sonst nur Text. Fremde Grafiken werden
  nicht übernommen, sondern aus den Daten neu gezeichnet; Quelle steht im Etikett „Angabe Dritter · …“.
- **Mehr Einblicke (Owner 28.11.2026):** je Ausgabe mindestens ein
  **Chartvergleich** (`compare`: zwei Reihen aus Originaldaten, z. B. FRED-CSV `fredgraph.csv?id=…`, `rebase: true` = Start 100;
  etwa Nasdaq gegen Rendite, Öl gegen Inflationserwartung, heute gegen 2000/2008), mindestens eine Angabe von **Banken,
  Researchhäusern oder Hedgefonds** (Strategen-Ziele, Positionierung, Fondsflüsse, eigene 13F-Daten aus dem Produkt Hedgefonds)
  und Stimmen von X mit Zahlen. Bloomberg-, Bank- oder X-Grafiken werden nicht übernommen, sondern aus den genannten Daten
  nachgezeichnet; die Quelle steht im Etikett.
- **Aufbau je Tag:** `lead: true` stellt eine Angabe direkt hinter den Überblick (Makro-Tag: Chart vorn; Bank-Tag: Zitat vorn;
  großer Kurstag: Auslöser vorn). `editorial` setzt Schlagzeile und Unterzeile. Ziel: 3–5 externe Angaben, mindestens
  zwei verschiedene Formate, kein Format zwei Tage hintereinander vorn.
- **Maßstab (Owner 17.12.2026):** absoluter Mehrwert für den Leser. Nach drei Minuten Marktbriefing weiß er mehr als
  nach einer Stunde Börsen-TV oder YouTube-Marktvideo: was passiert ist, warum, was es bedeutet und worauf er heute achten
  sollte. Jede Karte beantwortet eine Frage, die er sich stellt; Einordnung und Zusammenhang statt Zahlenliste.
- **Jeden Tag neu denken (Owner 17.12.2026):** keine festen Muster. Vor jeder Ausgabe die letzten Ausgaben ansehen und
  entscheiden, was heute Neues sagt; eigene Karten, die nur wiederholen (z. B. die KGV-Karte mit Nvidia vorn), nimmt
  `karten: {aus: ["valuation", …]}` in der Radar-Datei für diesen Tag heraus (Karten-ids wie in `latest.json`, der Überblick
  bleibt). Themen, Unternehmen und Formate wechseln mit dem Markt, nicht nach Kalender.
- **Ablauf:** Radar-Datei → PR → ci-gate grün → Squash-Merge → `content.yml` `teil=marktbriefing website=ja` → Seite prüfen →
  Instagram-Slides (`social.mjs`) und Kurzbericht an den Owner. Owner-Regeln: keine Empfehlung, keine Kursprognose, kein
  Kleingedrucktes auf Grafiken, X-Inhalte von Produkt-Neuigkeiten (z. B. FSD) gehören in News, nicht ins Marktbriefing.

## 11. Reports: eigene Listen als PDF (Modul `/reports/`)

Owner 06.12.2026: Der Kunde stellt Listen und Ranglisten selbst zusammen und liest sie als PDF im Heft-Design. Live unter
`/reports/` (Menü „Finden und vorsorgen“, Kopf „Reports“, Karte auf Home `/willkommen/`, Zugang free). Nicht zu verwechseln mit
den redaktionellen **Aktienreports** unter `/insights/reports/` (Abschnitt 8). Konzept, Entwürfe und Präsentation:
`docs/design/report-studio-2026-12/`.

| Teil | Ort |
|---|---|
| Seite, Oberfläche, Stile | `reports/index.html`, `reports/app.js`, `reports/app.css` (feste Fläche zwischen Kopf und unterem Rand, Rahmen von `assets/site-navigation.js`; Vollbild-Leser `#/p/…`) |
| Rechenkern und PDF-Seiten | `reports/core.js`, `reports/pdf.css` (alle Regeln nur in `#pdf`) |
| Datenstand | `products/reports/producer/build-data.mjs` → `/reports/data/data.js` und `status.json`; entsteht im Release-Bau (`scripts/vu2/build-release.mjs`) aus dem Screener-Universum desselben Baus, `discover/data/rows/US_REAL` und `quant/data/market/discover-series`; nie committet (`.gitignore`) |
| Tests | `products/reports/tests/reports.test.mjs` (RP-1 bis RP-7) |

Regeln:
- **Ein Report ist ein Rezept**, keine Datei: Ort (alle US-Aktien, S&P 500, Nasdaq-100, Dow Jones, Watchlist, Discover-Reihe,
  Thema), Bedingungen mit Stärke, Blickwinkel, Anzahl, Titel. Es steht im Link (`#/r/…` Report, `#/b/…` Bauen, `#/p/…` PDF).
  Gerechnet wird im Browser auf dem gemeinsamen Datenstand des Abends; je Kunde wird nichts gespeichert außer der Einstellung
  („Meine Reports“ liegen im Gerät; die Watchlist ist dieselbe Liste wie in Discover und Screener, `vu-discover-watchlist-v1`).
- **Umfang:** US-Aktien ab 300 Mio. $ Börsenwert mit Kurs (hält die Datei klein und Zerrwerte von Kleinstwerten draußen).
- **Eigene Rechnung, so beschriftet:** „KGV/KUV vor einem Jahr“ = Kennzahl × (1 + Wachstum TTM) / (1 + Kurs 1 Jahr), ohne
  Veränderung der Aktienzahl, nur bei Wachstum zwischen −75 % und +300 %. Der exakte Wert aus Berichts- und Kurshistorie ist ein
  eigener PR im Screener-Erzeuger (Vorher/Nachher).
- **Kein Quant-Gesamtwert**, solange `factorPublication.compositeAllowed` falsch ist; es gibt Bedingungen für Einzelfaktoren.
- **Kurse nur als Form:** je Aktie 32 Punkte zwischen Tief und Hoch eines Jahres, ohne Skala und ohne Kursniveau (Abschnitt 8,
  Tiingo-Kursniveaus nicht weitergeben).
- **Wortwahl** nach `docs/legal/WORTWAHL.md`: Trefferliste nach eingestellten Regeln, keine Empfehlung; Test RP-4.
- Fehlt der Datenstand (Erzeuger im Release-Bau gescheitert), zeigt die Seite eine Meldung; der Bau der übrigen Seite läuft weiter.
- **PDF nur in der App (Owner 07.12.2026):** `#/p/…` öffnet einen Vollbild-Leser wie ein Kiosk-Leser für Zeitschriften: Seiten nebeneinander zum Wischen, doppelt tippen oder zwei Finger zum Vergrößern, Pfeiltasten am Desktop, ganzer Bildschirm wo der Browser es erlaubt. Kein Speichern als Datei, kein Drucken (`@media print` zeigt nur einen Hinweis), kein „Link teilen“; Verweise in den Seiten sind im Leser still. Firmenlogos bleiben im PDF, ohne Quellenangabe (Owner-Entscheidung 07.12.2026, Risiko bewusst getragen). Bildschirmfotos kann eine Web-App nicht verhindern.

**Ausbau (Owner 12.12.2026, „Punkt 1 bis 10 komplett“):**
- **Fertige Reports auf der Startseite:** Diese Woche (gerade gemeldet, Watchlist-Woche, stärkste im S&P 500, starke Woche große Werte),
  Beliebt, alle 24 Discover-Reihen (Anzeigenamen und Blickwinkel in `LISTN`, `reports/app.js`), Themen (zwölf auf der Startseite,
  alle 54 unter `#/alle-themen`, Reihenfolge und Namen aus `discover/themes.js` über `data.js#themes`), Rückblick (Woche, Monat,
  Jahr: stärkste und schwächste), Dividende (fünf), Sektoren (Markt nach Sektoren und elf Sektor-Reports, Grundmenge `sec:<id>`),
  Quant (sieben Einzelfaktoren). Ein fertiger Report darf feste Spalten, Sortierung und feste Bedingungen tragen (`c`, `s`, `x`).
- **Report des Tages** wechselt täglich durch alle fertigen Reports mit Frage (`POOL`). Übersprungen wird, was an dem Tag unter fünf
  Treffer hat.
- **Neue Bedingungen:** Dividendenrendite, Dividende steigt seit Jahren, Dividende wächst, gerade Zahlen
  gemeldet, Quant Bewertung, Momentum, ruhiger Kurs, starke Woche, RSI niedrig/hoch, KBV, EV/EBITDA, FCF-Marge. Neue Blickwinkel:
  Woche, Cashflow, Dividende, Gemeldet.
- **Was auffällt:** drei bis fünf Sätze aus den Zahlen (`VUR.facts`, `core.js`) im Report und auf der PDF-Seite „Auf einen Blick“.
  Inhalt: Sektor-Schwerpunkt, Kurs gegen den Gesamtmarkt, Abstand zum Hoch, stärkste und schwächste Woche, gerade gemeldet, Dividende.
  Im Gerät zusätzlich „neu seit dem letzten Datenstand“ (`vu-rs-seen`). Die Sätze sind Bausteine, ohne KI, und beschreiben nur.
  Breite Reports ab 20 Treffern bekommen auf derselben PDF-Seite eine Tabelle nach Sektor.
- **Keine Termine, Stand heute (Owner 14.12.2026).** Reports zeigen nur, was heute feststeht. Geschätzte Termine der nächsten
  Quartalszahlen sind entfernt (keine freie offizielle Quelle, `free-source-map.json`, Fähigkeit L). Es bleibt „gerade Zahlen
  gemeldet“: der Tag, an dem der jüngste Quartals- oder Jahresbericht bei der SEC eingereicht wurde (`build-data.mjs#reportCalendar`).
- **Profilseiten (Owner 14.12.2026):** Je Unternehmen eine PDF-Seite „Im Profil“ mit demselben Text wie die Aktienseite
  (`aktie/reel-content/<T>.json`, Skill `reel-inhalte`): Kurz gesagt, So verdient es Geld (wer zahlt, wofür, wie das Geld fließt),
  Geldquellen mit Anteilen, was es schwer angreifbar macht, drei Stärken, drei Risiken, zuletzt passiert, acht Kennzahlen,
  sechs Quant-Faktoren und Kursverlauf. Die ersten zehn Treffer bekommen ein Profil, Watchlist-Reports bis zu 25. Die Profile
  ersetzen dann die Steckbrief-Seite. Der Leser lädt die Dateien beim Öffnen (je etwa 7 KB, statisch, kein Server-Aufruf);
  fehlt eine Datei, entfällt nur diese Seite. Der Text ist beschreibend, keine Bewertung.
- **Dividendenrendite** = gezahlte Dividenden des letzten Geschäftsjahres / Börsenwert heute. Nur gezählt, wenn das Geschäftsjahr
  höchstens 18 Monate zurückliegt. Dividendenwachstum, Jahre in Folge und Ausschüttung / FCF kommen aus dem Screener-Universum.
- **Ausgaben (wie ein Heft):** Im Leser legt „Ablegen“ den Report mit dem Datenstand des Tages im Gerät ab (`vu-rs-ed`, höchstens
  zwölf, die ältesten fallen bei vollem Speicher heraus). Unter „Meine Ausgaben“ öffnet er sich unverändert im Leser (`#/e/<n>`).
  Es wird nicht neu gerechnet. Es gibt keine Datei, keinen Druck und kein Teilen.
- **Europa (20.12.2026):** `build-data.mjs` liest zusätzlich `screener/data/universe-EUROPE.json` und schreibt einen eigenen Block
  `europe` (dieselben Spalten wie US, dazu Region, Börsenland, Anzeigewährung je Zeile, Berichtswährung, securityId, Grund je
  Lücke). Die US-Spalten bleiben byte-gleich; `core.js` hängt die Europa-Zeilen beim Laden an. Grundmengen: „Alle Europa-Aktien“,
  europäische Indizes (DAX, MDAX, SDAX, TecDAX, EURO STOXX 50, CAC 40, FTSE 100, SMI …) und Börsenländer (`land:DE` …); ein
  Report rechnet immer in einer Region. Kurse und Beträge in Euro, Einheit je Zeile (`fmt(k, v, i)`), Geschäftszahlen aus Fiscal.ai
  in Euro umgerechnet. Fertige Reports unter „Europa“, z. B. „DAX-Werte mit KGV unter 15“. **DAX als Vergleich** ist der Median
  der DAX-Mitglieder im Datenstand, kein Indexstand (Indexstände sind lizenziert, `multi-asset/instruments.json`). Gruppiert wird
  nach Börsenland statt Sektor. Ehrliche Lücken (Strich, Methodik-Seite nennt sie): Quant-Faktoren, RSI, relative Stärke, Woche,
  laufendes Jahr, Dividendenhistorie, Meldetermine, Profilseiten. Untergrenze 300 Mio. € Börsenwert; Titel ohne Geschäftszahlen
  bleiben drin (Lücke statt Auslassung).
- **Kosten:** Gerechnet wird im Browser auf der Datendatei des Abends. Es gibt keinen Server-Aufruf und keinen KI-Aufruf je Nutzer.

Offen: „Meine Reports“ und Ausgaben ins Konto (wie die Watchlist), Knopf „Als Report“ an Discover-Reihen, Kennzahlen aus
`screener/engine/fields.js` statt der eigenen Liste in `core.js`, Report-Abo per E-Mail (Pro).

## 12. Unternehmens-Reel der Aktienseite

Owner 06.12.2026: jede Aktie bekommt ein Reel zum Durchtippen (`/aktie/#/<T>/reel`, Einstieg unter dem Chart der
Aktienseite). Aufbau wie ein Reel: vollflächige Szenen, die von selbst weiterlaufen, Tippen rechts weiter, links zurück;
Schätzfrage, Wissensfrage und eine Firmenkarte für die eigene Sammlung (Punkte im Browser, `localStorage` `vu-reel-karten-v1`).

| Schicht | Woher | Umfang |
|---|---|---|
| Automatisch | `aktie/reel.js#compose` baut die Szenen im Browser aus der Discover-Aktiendatei (Umsatz, Gewinn, Verlauf, „Von 100 $ bleiben“, Zahlen-Check, Bewertung). Kein eigenes Datenartefakt. | jede Aktie mit Geschäftszahlen (rund 4.200 von 5.300, Stand 06.12.2026; `reel-queue.mjs` zählt) |
| Recherchiert | `aktie/reel-content/<T>.json` (Schema `vu-reel-content-1`): Hook, Satz, Sparten nach Umsatz und Gewinn (Geldkarte), Geldquellen, Stärken, Risiken, Fragen, Belege. | 4.970 von 5.320 (07.12.2026), Rest mit Absicht ausgelassen; Reihenfolge nach Börsenwert `node products/aktie/producer/reel-queue.mjs` |

**Aktualität (Owner 09.12.2026):** Ein Reel liegt höchstens ein paar Wochen hinter den Meldungen der Firma. Jede Datei trägt `datenstand` (Periodenende des jüngsten gelesenen 10-Q/10-K); `products/aktie/producer/reel-queue.mjs` meldet sie als veraltet, sobald die SEC einen jüngeren Bericht hat, der seit 21 Tagen eingereicht ist, oder der Stand älter als 4 Monate ist. Die Recherche liest außer dem Jahresbericht den jüngsten 10-Q und alle 8-K seitdem (Skill `reel-inhalte`). Anlass: Stichprobe 09.12.2026 (40 Reels) – Zahlen stimmten, aber Texte standen auf dem Stand des Jahresberichts (Umbenennung DCOM, Zukäufe TLN, abgeschlossene Übernahme WAT).

**Nicht falsch, nicht veraltet, nicht doppelt (Owner 09.12.2026):** drei Prüfungen ohne KI laufen bei jeder Änderung (`reel-check.mjs`, Tests RL-9 bis RL-12).
- *Falsch:* `products/aktie/producer/reel-fakten.mjs` gleicht jede Datei mit den SEC-Zahlen der Firma ab (`quant/data/sec/consumer`). Ein Datenstand, der kein Periodenende eines Berichts ist, Geldquellen-Anteile neben 100 % oder eine Margen-Schätzfrage zum Konzern, die mehr als 1,5 Punkte von den SEC-Zahlen abweicht, blockieren. Dollarbeträge ohne passende SEC-Kennzahl (meist Sparten) stehen als „offen“ im Aktualisierungs-Paket und brauchen einen Beleg. Stand 09.12.2026: 64 % aller Beträge automatisch bestätigt.
- *Veraltet:* `reel-queue.mjs --veraltet` (neuer Bericht nach 21 Tagen) und `reel-paket.mjs --ereignisse` (wesentliche 8-K, Form 25, Fusionsunterlagen nach dem Stand der Datei). Kein vorgetäuschter Stand: `reel-fakten.mjs --basis <ref>` findet Änderungen nur an Datum und Belegen (RL-12); endet das SEC-Bündel mehr als 15 Monate zurück, schlägt das Paket keinen Datenstand vor.
- *Rhythmus (Owner 10.12.2026):* ein Lauf pro Woche (Sonntag), und nur Reels mit Anlass: `reel-paket.mjs --veraltet` (die SEC führt einen neueren Bericht oder eine Ergebnis-Mitteilung 8-K 2.02 als der Datenstand), `reel-paket.mjs --ereignisse` (wesentliche Meldungen und Chefwechsel 5.02 nach dem Stand), `reel-queue.mjs --veraltet` (Aufräumfälle). `reel-fakten.mjs --aktualitaet` zeigt, ob der Text Zahlen des Datenstands nennt.
- *Geschäftsmodell, Burggraben, Zuletzt passiert (Owner 12.12.2026):* drei optionale Felder, je Aktie einzeln recherchiert (Skill `reel-inhalte` Schritt 4b), keine Vorlage je Branche. `burggraben.fall` ist `klar` (Schutz im Bericht beschrieben und mit Zahlen gestützt, 1–2 feste Arten, 2–3 Wettbewerber aus dem Bericht), `nische` oder `keiner` (dann „Worauf es ankommt“); im Zweifel der schwächere Fall. Der Titel der Stärken-Folie folgt dem Fall und behauptet ohne Einordnung nur „Worin X stark ist“. `zuletzt` nimmt nur Ereignisse aus Pflichtmeldungen und blendet sie nach 183 Tagen aus. Jede Aussage nennt ihre Belege (`beleg`, Nummern in `belege`); Test RL-15.
- *Warum? (Owner 23.12.2026):* Feld `warum` nennt je Aktie 1–3 Gründe hinter den jüngsten Zahlen, so wie die Firma sie in Bericht oder Mitteilung angibt, dazu freiwillig einen übersetzten Satz aus der Telefonkonferenz mit Sprecher, Datum und Beleg (eigene Szene). Im Netz recherchiert, keine Firecrawl-Mitschriften (Owner: zu viele Credits). Aktuell durch die Bauart: `warum.periode` muss dem `datenstand` entsprechen oder jünger sein (RL-17; Auslandsfirmen: Quartale aus dem 6-K, Liste `reel-queue.mjs --warum-alt`, Pflicht in jedem Aktualisierungslauf), jede Aktualisierung schreibt die Gründe neu (`reel-check`, Pflicht ab Stand 03.01.2027, sonst `warumOffen`), die Szene verschwindet 270 Tage nach dem Periodenende. Bestand am 01.01.2027 in einem Durchgang gefüllt (Owner): wörtliche Begründungssätze aus den SEC-Berichten (`firecrawl-fiscal-test.yml`, `modus=stories`, `scripts/filings/stories.mjs`) und aus den Mitteilungen in `belege` (Europa, `scripts/filings/europa.mjs`), daraus die Texte; der SEC-Lauf meldet zugleich Stories mit älteren Zahlen (`neuer`). Lücken: `reel-queue.mjs --ohne-warum`. Einstieg auf der Aktienseite: Zeile mit der ersten Frage unter der Kachel „Aktienanalyse“ und unter dem Reel in `/analyse` (`warumZeile` in `aktie/app.js`), öffnet das Reel direkt in der Szene.
- *Doppelt:* eine Firma, ein Inhalt. Aktiengattungen derselben CIK teilen sich die Datei der Hauptgattung; `reel-klassen.mjs --sync` schreibt die Kopien (vorher liefen 22 von 42 Firmen auseinander).
- *Schnell:* Aktualisieren heißt nicht neu recherchieren. `reel-paket.mjs` legt Kennzahlen, Meldungen seit dem Datenstand und offene Beträge zusammen; gelesen wird nur die Ergebnis-Mitteilung und jede wesentliche Meldung, geändert nur, was der neue Stand berührt.

**Europa (21.12.2026):** Deutsche und europäische Aktien bekommen ihre recherchierten Inhalte unter `aktie/reel-content/europa/<Kürzel>.json`,
Kürzel mit Börsensuffix wie in Insights und der Watchlist (`SAP.DE`, `AIR.PA`), dazu das Feld `securityId` aus dem Europa-Katalog
(`ref_SAP_DE_XETR`). Verzeichnis `aktie/reel-content/europa/index.json`: `tickers` (Kürzel → Stand) wie das US-Verzeichnis und `securityIds`
(securityId → Kürzel); die Aktienseite findet eine Europa-Aktie so über das Kürzel oder die securityId. Eigener Ordner, damit die
SEC-Werkzeuge (`reel-queue --veraltet`, `reel-check`, `reel-fakten`, `reel-klassen`) die Dateien nicht als „ohne Aktie“ aufräumen.
Europa-Dateien sind so vollständig wie US-Dateien (Owner 21.12.2026: Europa wie eine neu aufgenommene US-Aktie, ohne Sonderregeln):
`geschaeft`, `segmente`, `burggraben`, `zuletzt` und `warum` sind Pflicht; liegen nur Neunmonatszahlen vor, kommen die Sparten aus dem letzten
vollen Geschäftsjahr. Beträge in der Berichtswährung (`segmente.einheit` „Mrd. €“/„Mio. €“, bei Dollar-Berichtern wie QIAGEN „Mrd. $“, sonst £, CHF, SEK, DKK, NOK; fehlende Sparten oder Ereignisse nur mit Grund in `ohneFelder`, bewusst ausgelassene Aktien in `reel-ausgelassen-europa.json`),
Prüfung gegen die Fiscal.ai-Zahlen der Europa-Aktiendatei (`node products/aktie/producer/reel-europa.mjs --check`, Sparten-Summe ±2 %
wie US; Banken, Versicherer und Sparten vor Konsolidierung nennen den Grund in `segmente.ohneSummenabgleich`), Warteschlange `--plan` (DAX, dann MDAX, TecDAX, SDAX, EURO STOXX 50, je Gruppe
nach Börsenwert), Aktualität `--veraltet` (neues Geschäftsjahr, Quartal seit 60 Tagen, älter als 4 Monate; läuft in
`reel-queue.mjs --veraltet --json` unter `europa` mit), Verzeichnis `--index`. Test `products/aktie/tests/reel-europa.test.mjs`.

Regeln für recherchierte Inhalte: Zahlen nur aus Bericht oder Mitteilung des Unternehmens, mindestens zwei Belege mit Adresse
und Abrufdatum, Wortwahl nach `docs/legal/WORTWAHL.md` (die Prüfung in `VUReel.validateContent` lehnt Empfehlungsworte ab).
Eine ungültige Datei wird nicht gezeigt; die Seite fällt auf das automatische Reel zurück. Nach jeder Änderung:
`node products/aktie/producer/build-reel-index.mjs` (Verzeichnis `aktie/reel-content/index.json`) und
`node --test products/aktie/tests/reel.test.mjs core/tests/state/reel-fakten.test.mjs`. Ablauf für neue Inhalte: Skill `reel-inhalte`.
Die Faktenprüfung des ganzen Bestands gegen die SEC-Zahlen ist ein Zustandstest (24.12.2026, nach AIAI): Kommt ein Bericht mit dem
SEC-Lauf nach, blockiert er nur PRs, die Reel-Inhalte oder ihre Eingänge berühren; im Zeitplan (Core-CI, Job `live`) öffnet er ein
Issue `pipeline-alarm`, bis die Datei mit dem Skill nachgezogen ist.

Produktbereich `/reels/` (Owner 07.12.2026, Modul `reels`, Menü „Entdecken“): Musterbeispiele Amazon, Tesla, NVIDIA, Apple,
Kürzelsuche und Zähler aus `index.json`; abgespielt wird immer auf der Aktienseite. Die Startseite zeigt Amazon und Tesla
(`scripts/home/build-home.mjs`, `REEL_TILES`). Test `products/reels/tests/reels.test.mjs`.

Aktuell halten: Ein recherchierter Inhalt gilt bis zum nächsten Geschäftsjahr. `node products/aktie/producer/reel-queue.mjs
--veraltet` nennt die Dateien, die neu recherchiert werden (neues Geschäftsjahr in der Aktiendatei, Stand älter als
12 Monate, Aktie nicht mehr im Universum; Test RL-7). Der geplante Lauf (sonntags 14:37) nimmt bis zu 150 Aktien:
`reel-queue.mjs --plan --n 150` mischt Aktualisierung und neue Aktien und ordnet nach Börsenwert, größte zuerst
(Owner 07.12.2026; Test RL-8). Ein Quartal Verzug ist hinnehmbar, die Szenen „Größenordnung“, „Verlauf“ und „Bewertung“
kommen ohnehin täglich aus der Aktiendatei. Keine Datei bekommen: SPACs ohne Geschäft, Fonds, Royalty Trusts ohne
Mitarbeiter, börsennotierte Anleihen, Firmen nach Insolvenz oder Delisting; sie stehen mit Grund in
`products/aktie/producer/reel-ausgelassen.json` (Stand 07.12.2026: 350 von 5.320), die Warteschlange überspringt sie.
