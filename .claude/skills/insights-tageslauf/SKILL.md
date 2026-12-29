---
name: insights-tageslauf
description: Schreibt und veröffentlicht die Insights-Tagesartikel von Vision Universe automatisch (zwei Läufe an jedem Tag, auch am Wochenende: 6 Uhr großer Wert, 12 Uhr Nebenwert oder Zukunftsthema). Nutzen im geplanten Tageslauf oder wenn der Owner "Insights-Artikel für heute" möchte.
---

# Insights-Tageslauf

Ziel: an jedem Tag zwei Artikel unter `/insights/` live, auch am Wochenende und an Börsenfeiertagen (Owner 29.11.2026), ohne dass der Owner eingreifen muss, in **zwei Läufen**
(Owner 10.11.2026): der **Frühlauf** (Start 4:47 Uhr, live gegen 6 Uhr) schreibt das „Tagesthema“ über einen großen Wert
aus der US-Sitzung des Vortags; der **Mittagslauf** (Start 10:47 Uhr, live gegen 12 Uhr, vor der US-Eröffnung) schreibt
„Nebenwert im Fokus“ oder ein Zukunftsthema. Jeder Lauf schreibt **einen** Artikel; der Auftrag nennt, welcher Lauf es ist.

**Tage ohne US-Sitzung am Vortag** (Samstag, Sonntag, Tag nach einem Börsenfeiertag): Es erscheinen trotzdem beide
Artikel. Der Frühlauf nimmt das wichtigste Börsen- oder Unternehmensthema seit der letzten Sitzung (Wochenrückblick,
große Firmennachricht vom Wochenende, Termine der neuen Woche) mit einem großen Wert; der Mittagslauf bevorzugt ein
Zukunftsthema oder einen Nebenwert mit Nachricht aus der Woche. Kursdaten stammen dann vom letzten Handelstag, und der
Text sagt das („Schlusskurs vom Freitag“). Kein Abbruch, nur weil die Börse geschlossen war.

**Story statt Tagesmeldung:** Die Artikel werden Stunden später gelesen, und der Kurs kann bis dahin drehen. Deshalb nie
nur „Aktie X stieg um Y Prozent“: Der Kursausschlag ist der Anlass, das Thema ist die Geschichte dahinter (Geschäft,
Branche, Zahlen, was als Nächstes ansteht). Titel und Teaser so, dass sie auch nach einer Gegenbewegung stimmen. Dazu ein **`googleTitel`** (höchstens 60 Zeichen, Test IN-4): Firma bzw. Aktie und Anlass vorn, etwa „Micron-Aktie: Rückkauf über 35 Mrd. Dollar nach CHIPS Act“. Das ist der Titel in der Google-Suche; die lange Überschrift bleibt `titel`/`seoTitel`. Original jedes Artikels ist www.visionuniverse.de/news/<slug>/, research ist nur der Platzhalter der App (Owner 12.12.2026). Im Text
den Stand nennen („Schlusskurs vom …“) und die nächsten Termine. Grundlage und Regeln:
`docs/publishing/HANDBUCH.md` Abschnitt 6 und 8, `docs/legal/WORTWAHL.md`. Vorlage für Aufbau und Ton: die Artikel in
`products/insights/artikel/` (Nvidia, Take-Two).

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

## Ablauf

1. **Repo und Zweig.** Auf dem neuesten `main` arbeiten: `git fetch origin main` und den Arbeitszweig der Sitzung neu von
   `origin/main` anlegen (`git checkout -B <zweig> origin/main`). Lehnt der Push danach ab, weil auf dem Remote-Zweig noch
   der gestrige, schon gemergte Stand liegt: `git merge -s ours origin/<zweig>` und normal pushen, nie Force-Push. Läuft schon ein Insights-PR oder steht der Artikel dieses Laufs (Früh oder Mittag) für heute schon in `insights/artikel.json`: nichts tun.
2. **Europa-Rotation zuerst prüfen (21.12.2026: etwa jeder dritte Artikel über eine deutsche oder europäische Aktie).**
   `node products/insights/themen.mjs --rotation` sagt, ob dieser Lauf ein **Europa-Lauf** ist (keiner der letzten zwei
   Artikel hatte eine Europa-Aktie). Dann ist der Hauptwert eine europäische Aktie, **DAX und MDAX bevorzugt**, sonst
   TecDAX oder ein Leitindex (EURO STOXX 50, CAC 40, SMI …); Rubrik und Uhrzeit bleiben die des Laufs (Frühlauf: großer
   Wert, z. B. ein DAX-Wert mit Nachricht seit dem letzten Xetra-Schluss; Mittag: Nebenwert oder Zukunftsthema mit
   MDAX-/TecDAX-Wert; Nachmittag/Abend: großer Wert mit Tagesnachricht). Das gilt auch, wenn der Auftrag des Laufs
   „aus der US-Sitzung“ sagt: der Anlass ist dann die Xetra- bzw. Heimatbörsen-Sitzung. Kandidaten:
   `node products/insights/themen.mjs --europa` (DAX/MDAX zuerst) und Nachrichten des Tages (Ad-hoc-Mitteilungen,
   Quartalszahlen, Hauptversammlungen, Übernahmen; Quellen zuerst Investor-Relations-Seite und Pflichtmitteilungen, dann
   Handelsblatt, FAZ, Reuters, Bloomberg). Findet sich nach sechs geprüften Europa-Kandidaten keiner mit drei Quellen,
   darf der Lauf einen US-Wert nehmen; dann ist der nächste Lauf wieder ein Europa-Lauf.
   **Europa-Regeln:** `ticker` mit Börsensuffix wie im Europa-Universum (`SAP.DE`, `ALV.DE`, `AIR.PA`, `NESN.SW`);
   `snapshot.mjs` friert Kurs in Euro, Fiscal.ai-Zahlen und den DAX-Vergleich ein (HANDBUCH §8). Beträge in Euro, keine
   Dollarumrechnung im Text. 13F-Fondsdaten gibt es für Europa nicht, also keine Fondsabsätze. `screens.mjs` nimmt
   App-Screens nur auf, wenn die Aktienseite die Europa-Aktie zeigt; sonst bleibt der Artikel ohne App-Screens dieser Aktie
   (Test IN-7 lässt das für `region: EUROPE` zu). `themen`: ein bis zwei passende Themenwelten in normaler Schreibweise
   (z. B. „Software & Cloud“, „Rüstung & Verteidigung“). Die Datenbox nennt „Geschäftszahlen aus den Unternehmensberichten“ (ohne Namen des Datenanbieters); den Bezug
   auf SEC-Meldungen im Text weglassen. Recherchierter Hintergrund steht oft schon im Reel-Inhalt
   `aktie/reel-content/europa/<Kürzel>.json` (Sparten, Belege).
2b. **Themen wählen.** Zwei Quellen für Kandidaten, in dieser Reihenfolge:
   - **Nachrichten des Tages:** Quartalszahlen von gestern Abend und heute früh, Übernahmen, Zulassungen, Gerichts- und
     Politikentscheidungen, Ausblicke (Websuche „earnings today“, „stock movers today“, Wirtschaftskalender).
   - **Unsere Daten:** `node products/insights/themen.mjs` (größte Tagesbewegungen, groß und Nebenwerte; mit `--europa`
     zusätzlich DAX, MDAX, TecDAX und Leitindizes).
   - **Was gesucht wird:** der Search-Console-Bericht (täglich 02:23 UTC, 03:23 Uhr Berlin, intern im Datenzweig):
     `git fetch -q origin data/live && git show origin/data/live:seo/search-console/latest.json`. Er nennt je Artikel
     Klicks, Impressionen, Position, die Suchbegriffe und den Indexierungsstand. Nutzen: Themen, nach denen Leser schon
     suchen, und Begriffe, die in Titel und Teaser gehören. Fehlt der Bericht, ohne ihn weiter.
   Ein Thema trägt, wenn es einen benennbaren Anlass gibt. **Branchenbewegungen zählen ausdrücklich** (z. B. „Chipwerte
   steigen zweistellig“): dann eine Aktie als Hauptwert mit Datenkasten nehmen und die Branche im Text einordnen. Eine
   Bewegung ohne bekannten Grund darf Thema sein, wenn der Artikel das offen sagt und mit Zahlen, Branche und Daten trägt.
   Nicht nehmen: Aktien „(schon in Insights)“, Pennystocks unter 2 Mrd. $, reine Gesundheits- oder Strafverfahrensthemen
   über Personen. Es gibt fast jeden Tag genug Stoff: erst aufgeben, wenn mindestens sechs Kandidaten geprüft sind.
3. **Recherchieren.** Mindestens drei Quellen mit Adresse für den Artikel insgesamt (nicht drei Bestätigungen derselben Ursache) (Unternehmensmitteilung, SEC-Meldung oder
   Investor-Relations-Seite zuerst, dann große Medien). Jede Zahl im Text hat eine Quelle oder stammt aus unseren Daten.
   Widersprüche: Spanne nennen oder weglassen. Was nur eine Quelle meldet, so kennzeichnen („laut …“).
   Nie in `quellen`: ein Datenlieferant von uns, auch wenn er zugleich Medium ist (weder als Medium noch als Link; der Bau bricht sonst ab). Steht eine Aussage nur dort, mit Pressequelle, Unternehmensmeldung oder Behörde belegen oder weglassen.
4. **Schreiben.** `products/insights/artikel/<datum>-<slug>.json`, Felder wie in den Vorlagen, dazu
   `"pruefung": "automatisch"` und `"zeit": "<HH:MM>"` (06:00 im Frühlauf, 12:00 im Mittagslauf). 4–6 Abschnitte,
   ca. 3.500–5.000 Zeichen, ein Abschnitt `"h": "Was unsere Daten zeigen"`
   mit `"daten": "<TICKER>"`. Ton: sachlich, konkret, kein Hype, keine Empfehlung, kein Kursziel (auch keine Kursziele
   Dritter), keine Aufforderung. Wörtliche Zitate nur mit Sprecher und Medium, englische als „(übersetzt)“.
   Privatpersonen, gegen die nur Vorwürfe bestehen, nicht namentlich nennen.
   Fondsdaten (`daten.aktien.<T>.fonds`): `anzahl` sind die Fonds, die die Aktie **halten**; `verkaeufer` zählt auch
   Komplettverkäufer, die nicht mehr halten. Daher nie „Unter den N Fonds gab es K Käufer und V Verkäufer“, sondern
   „Von den großen Fonds … haben K aufgestockt oder sind neu eingestiegen, V haben reduziert oder sind ausgestiegen; N halten die Aktie.“
   Kursangaben Dritter („laut …“) gegen die Quelle prüfen, nicht aus der Erinnerung; „erstmals“, „größter seit …“ nur mit Beleg.
4b. **Diagramme (Owner 18.11.2026).** Wo der Text Zahlen nennt, kommt mindestens ein Diagramm dazu, in der Regel eins
   bis zwei je Artikel: `abschnitte[].diagramm` (Objekt oder Liste) mit `titel`, `art` (`saeulen` für Zeitreihen wie
   Quartalsumsätze, `balken` für Vergleiche wie Sparten oder Börsenwerte), `einheit`, `werte` (`[["Q3 26", 16.9, true], …]`,
   `true` = hervorgehoben in Neongrün, meist der jüngste oder der Hauptwert), `quelle` und optional `hinweis` (z. B. „Ausblick“
   oder „eigene Rechnung“). Nur Zahlen aus den Quellen des Artikels oder aus unseren Daten; keine Kursreihen in Dollar.
5. **Daten und App-Screens.** `node products/insights/snapshot.mjs <datei>`, dann `node products/insights/screens.mjs <datei>`.
6. **Bilder (Pflicht, jeder Artikel).** Jeder Artikel bekommt einen Aufmacher mit Bezug zur Firma und mindestens ein
   Bild im Text (`abschnitte[].bild` mit `text` als Bildunterschrift). Reihenfolge der Quellen:
   1. Offizielles Pressematerial: Newsroom, Media-/Press-Kit, Investor-Relations (z. B. Produktbilder auf `newsroom.amd.com`).
   2. Offizielle Bilder der Firmenwebsite: `og:image` der Startseite, Produkt- und Kampagnenbilder unter der eigenen
      Domain (z. B. `ui.com/microsite/static/…`).
   3. Erst wenn beides fehlt: ein KI-Bild **eigens für diesen Artikel** (Higgsfield, vom Owner dauerhaft freigegeben,
      10.11.2026), mit `"ki": true` (Bildzeile „KI-Bild“). **Kein Vorrat, keine Standard- oder Branchenbilder**
      (Owner 10.11.2026: ein allgemeines Gaming-Bild zu GTA VI passte nicht). Das Motiv zeigt den konkreten Gegenstand
      des Artikels: das Produkt, den Standort, die Anlage, das Ereignis, so nah an der Wirklichkeit wie möglich, ohne
      Logos, ohne erfundene Produkte der Firma, ohne erkennbare Personen. Vor dem Bestellen in einem Satz prüfen: „Würde
      ein Leser das Bild ohne Überschrift diesem Artikel zuordnen?“ Wenn nein, anderes Motiv.
      Weg: Bildauftrag `brand-media/publishing/image-jobs/insights-<datum>-<slug>.json` (Stil-Satz aus HANDBUCH
      Abschnitt 5, `qwen-image-3`, 2k, 16:9, höchstens 2 Bilder, Limit 0,30 USD) als eigener kleiner PR mergen, dann den
      Workflow „Brand Media · Higgsfield Bilder“ auf `main` mit `generate`, Budget 0,30 und
      `APPROVE-HIGGSFIELD-IMAGE-JOB` starten. Nach dem Lauf liegen die Bilder auf dem Zweig `media/higgsfield-images`
      unter `<job_id>/` (`git fetch origin media/higgsfield-images` und `git show FETCH_HEAD:<job_id>/<datei>`). Jedes erzeugte Bild ansehen; passt es nicht, nicht
      verwenden, sondern mit anderem Motiv neu bestellen.
   **Nie App-Screens als Aufmacher (Owner 07.12.2026).** `"bild": {"typ": "app"}` ist abgeschafft (Test IN-20): Ein Bild
   aus unserer App ist kein Titelbild. Sperrt die Firma den Abruf ihrer Bilder (Bot-Sperre, 403), gleich Stufe 3 bestellen,
   nicht erst am Ende des Laufs. Die Bildbestellung dauert mit PR und Workflow etwa 30 Minuten; lieber erscheint der
   Artikel etwas später als mit einem schlechten Aufmacher. Präsentationsfolien mit Text sind kein Aufmacher, höchstens
   ein Bild im Text.
   Keine Agenturfotos, keine Bilder von Medien, keine Personenfotos außer offiziellen Vorstandsporträts. Bildmarken
   (Logos) nur auf offiziellem Material. Keine Partner-Logos-Kacheln („AMD × Oracle“) als Aufmacher: lieber Produkt,
   Standort oder Rechenzentrum. Zuschnitt 16:9 auf 1600 × 900 nach `insights/img/<slug>-<motiv>.jpg`, freigestellte
   Produktbilder auf Weiß, mit `"quelle"` (Firmenname). Jedes Bild vor dem Einbau ansehen: Es muss zum Artikel passen,
   nicht nur zur Branche.
   Der Aufmacher muss 16:9 mit mindestens 1600 px Breite sein (Test IN-20): Er füllt auf www die News-Bühne; hochkante
   oder kleine Bilder wirken dort abgeschnitten oder unscharf.
   **Aufmacher für die Bühne (Owner 23.11.2026).** Der Aufmacher steht auf www groß als Bühne (Startseite, News).
   Darum: (a) Das Motiv füllt das ganze Bild bis an die Ränder, kein einzelner Gegenstand, der auf schwarzem oder
   weißem Grund schwebt. (b) Es zeigt das Thema des Artikels, nicht nur die Branche: eine Crash-Woche bekommt ein
   Crash-Motiv (Handelssaal, rote Kurstafel), keinen Chip. (c) Kein Text im Bild. (d) Vor dem Einbau einmal als
   16:9-Bühne ansehen (Startseite und /news/, Handy und Computer). Passt der Aufmacher nicht, nimmt www selbst das erste
   Querformat-Bild aus dem Artikel (`bildQuer` in insights/artikel.json); das ist nur ein Notbehelf.
   **Themen und Firma (www-News, „Nach Aktien“ / „Nach Themen“).** `"themen"`: ein bis zwei Themenwelten aus Discover
   (`themes[].title` in `discover/data/stocks/US_REAL/<TICKER>.json`, in normaler Schreibweise, z. B. „Halbleiter & Chips“),
   die zum Artikel passen, nicht alle der Aktie. `"firma"` nur, wenn die Hauptfirma nicht der erste Ticker ist
   (z. B. Anthropic: `{"ticker": "ANT", "name": "Anthropic"}`); sonst nimmt der Bau den Namen der ersten Aktie.
6b. **Die Seite auf www.** `build.mjs` schreibt zusätzlich `landing/news/<slug>/index.html`
   (`scripts/website/www-news.mjs` → `www-artikel.mjs`): dieselbe Geschichte, lesbar ohne App und ohne Konto. Nichts
   extra zu tun, aber die Seite gehört in denselben Commit (`landing/` nicht vergessen) und wird nach dem Merge unter
   `https://www.visionuniverse.de/news/<slug>/` mitgeprüft.
6b. **Faktenprüfung vor dem Veröffentlichen (Pflicht, Audit 08.12.2026).** Im Audit waren 26 Aussagen in 20 Artikeln
   falsch, ungenau oder nicht belegbar: Zahlen einer anderen Quelle zugeschrieben („laut CNN“ ohne CNN-Beleg), Zitate, die
   es nicht gibt, gerundete Zwischenstände als Schlusskurse, „Vereinbarungen“, wo die Quelle „Partnerumfeld“ sagt. Darum
   vor Schritt 7 jede Zahl, jedes Zitat und jede Rangaussage einzeln gegen die Quelle stellen, die der Text nennt, mit
   abgerufener Seite (nicht aus der Suchvorschau oder Erinnerung). Unabhängig ein Subagent (frischer Kontext, nur Artikel
   und Quellenliste): je Aussage Fundstelle wörtlich oder „nicht belegt“. Nicht belegt heißt umformulieren, eine
   abrufbare Quelle nennen und in `quellen` aufnehmen oder streichen. Eine nicht abrufbare Seite (Paywall, 403, 451) ist
   kein Beleg. Zwischenstände im Handel heißen „im Tagesverlauf“ oder „vorbörslich“, nie wie ein Schluss. Wörtliche
   Zitate nur, wenn der Wortlaut in einer abgerufenen Quelle steht.
7. **Bauen und prüfen.** `node products/insights/build.mjs`, dann
   `node --test "products/insights/tests/*.test.mjs" "core/tests/*.test.mjs"`. Jede Quellenadresse einmal abrufen; tote
   Adressen ersetzen. Die Artikelseite im Browser ansehen (Desktop und 390 px): keine leeren Bilder, kein Überlauf.
   **Bilder auf dem iPhone (Owner 23.11.2026):** Beide Fassungen, `/insights/<slug>/` und `landing/news/<slug>/`, im
   Playwright-Profil `devices['iPhone 15']` öffnen und für jedes Bild Anzeigegröße gegen Bildgröße vergleichen: Der Aufmacher
   steht im Querformat (Höhe etwa Breite × 9/16), kein Bild ist gestreckt oder stark hochgezoomt. Neue Stylesheets oder
   Skripte unter `landing/web/` gehören in die Stempel-Liste von `landing/scripts/build.mjs` (Test in
   `landing/tests/build.test.mjs`), Artikelbilder auf www tragen keine feste Höhe (IN-21). Nach dem Merge live im
   iPhone-Profil mit frischem Browserkontext prüfen, nicht nur per `curl`.
8. **Veröffentlichen.** Commit, Push, PR „Insights <Datum> <Früh|Mittag>: <Titel>“. Bei grüner CI (das Vercel-Limit
   „rate limited“ zählt nicht) mit Squash mergen. Konflikte mit `main` durch Einspielen von `main` lösen, nie Force-Push.
   Danach prüfen, dass der Artikel unter www.visionuniverse.de/news/<slug>/ antwortet (das Original; IndexNow meldet ihn um 07:23 bzw. 13:23 UTC) und unter research.visionuniverse.de (die Auslieferung kann wegen der
   Datenläufe bis zu einer Stunde dauern; `/insights/` ist öffentlich, ohne Passwortmaske).
9. **Melden.** Zum Schluss zwei Zeilen: welcher Artikel live ist (Adresse) oder warum nichts erschien. Meldet der
   Search-Console-Bericht einen älteren Artikel als nicht indexiert (`urteil` nicht `PASS`), das in einem Satz dazuschreiben.

## Wann nichts veröffentlicht wird

**„Kein Thema“ ist kein Abbruchgrund (Owner 23.12.2026):** „Es gibt genug Themen … wenn es mal keine reinen
Aktien-News gibt, dann kann man auch ein bisschen abseits gehen.“ Jeder Lauf (Früh, Mittag und die Zusatzläufe)
veröffentlicht einen Artikel. Findet sich keine Firmennachricht, in dieser Reihenfolge weitersuchen: (1) die
meistbeachtete Wirtschafts- oder Tech-Nachricht des Tages mit börsennotierten Bezugswerten, auch wenn die Firma selbst
nicht börsennotiert ist (SpaceX-Start oder SpaceX-Chipkauf mit Nvidia/Tesla, Tesla, Politik, Raumfahrt, KI);
(2) Branchen- oder Markttrend des Tages (Sektorbewegung, Konjunkturdaten, Rohstoffe) mit 1–4 großen Werten. Eine feste
Rotation Europa/USA gibt es nicht: Europa nur, wenn dort das stärkste Thema liegt. Medienberichte (NYT, Reuters,
Bloomberg) dürfen das Thema sein, wenn sie klar zugeordnet sind („laut New York Times“) und der Text sagt, ob die Firmen
sie bestätigt haben. Eine Aktie, die heute schon Thema war, darf Bezugswert sein, wenn das Ereignis ein anderes ist.

Abbrechen ohne Veröffentlichung nur bei Fehlern: wenn nach sechs geprüften Kandidaten aller drei Stufen keiner mit drei Quellen trägt, ein
Test rot bleibt, die Daten von gestern fehlen (`kursStand` älter als drei Handelstage) oder das Thema heikel ist
(Strafverfahren gegen Personen, Gesundheitsangaben, Kriegsereignisse). Dann nur melden.
