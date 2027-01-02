---
name: reel-inhalte
description: Recherchiert und schreibt die Inhaltsdateien für das Unternehmens-Reel der Aktienseite (aktie/reel-content/<T>.json: Hook, Satz, Geschäftsmodell, Sparten, Geldquellen, Burggraben, Stärken, Risiken, Warum?, Zuletzt passiert, Fragen, Belege). Nutzen im geplanten Lauf oder wenn der Owner "Reel für <Aktie>" oder "weitere Reels" möchte.
---

# Reel-Inhalte

Jede Aktie mit Geschäftszahlen hat schon ein automatisches Reel (`aktie/reel.js`, Szenen aus der Discover-Aktiendatei). Dieser
Lauf vertieft es: je Aktie eine recherchierte Datei `aktie/reel-content/<T>.json` (Schema `vu-reel-content-1`). Vorlage für
Aufbau, Ton und Länge: `aktie/reel-content/AMZN.json`. Regeln: `docs/publishing/HANDBUCH.md` Abschnitt 12, `docs/legal/WORTWAHL.md`.

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

## Ablauf

1. **Zweig.** Auf dem neuesten `main` arbeiten (`git fetch origin main`, Arbeitszweig neu von `origin/main`).
2. **Aktien wählen.** `node products/aktie/producer/reel-queue.mjs --plan --n <Anzahl>` (geplanter Lauf: 150) nennt den
   Wochenplan, größter Börsenwert zuerst (Owner 07.12.2026), Aktualisierung und neue Aktien gemischt:
   „aktualisieren“ mit Grund „neues Geschäftsjahr“ (Aktiendatei hat ein jüngeres Jahr als die Datei), „neuer Bericht“
   (seit dem `datenstand` der Datei hat die Firma einen 10-Q oder 10-K eingereicht, älter als 21 Tage), „ohne Datenstand“
   oder „älter als 4 Monate“ → Datei auf den neuesten Stand bringen; „neu“ → Datei anlegen. Dazu die Aufräumliste „ohne Aktie“ (nicht mehr
   im Universum) → bei neuem Kürzel unter dem neuen Kürzel neu anlegen, sonst die Datei entfernen. Aktien ohne eigenes Geschäft
   (SPAC, Fonds, Trust, börsennotierte Anleihe, delistet) bekommen keine Datei, sondern einen Eintrag mit Grund in
   `products/aktie/producer/reel-ausgelassen.json`; die Warteschlange überspringt sie dann. Nennt der Auftrag Aktien, gelten die.
3. **Aktualisieren (schneller Weg, Owner 09.12.2026).** Für jede Datei mit Grund „neuer Bericht“, „neues Geschäftsjahr“ oder
   „ohne Datenstand“ zuerst das Paket bauen: `node products/aktie/producer/reel-paket.mjs <T …> --out <ordner>`. Es enthält die
   SEC-Kennzahlen (Jahr, Quartale), alle Meldungen seit dem Datenstand mit Adresse (wesentliche markiert: Übernahme/Verkauf
   abgeschlossen, Delisting, Insolvenz, Kontrollwechsel, Fusionsunterlagen), die offenen Beträge der Faktenprüfung und die
   Gattungen derselben Firma. Dann nur lesen, was das Paket nennt: die Ergebnis-Mitteilung zum neuen Bericht (8-K Item 2.02,
   Anlage 99.1) und jede wesentliche Meldung; den 10-Q/10-K nur für eine Zahl, die dort allein steht. Nur die Sätze ändern,
   die der neue Stand berührt (Zahlen mit Zeitraum, Ereignisse, Zeitform); was stimmt, bleibt. `datenstand` auf das Periodenende
   des neuen Berichts. Dazu immer `warum` zum neuen Datenstand schreiben (Schritt 4c); die Gründe des alten Quartals fliegen raus. Bei mehreren Gattungen nur die Hauptdatei schreiben, dann `node products/aktie/producer/reel-klassen.mjs --sync`.
   Geschäftsjahr neu (10-K): Sparten und Geldquellen auf das neue Jahr bringen, dann wie eine neue Datei prüfen.
   Ein Betrag unter „offen“ in Hook, Schätzfrage oder Quiz braucht einen Beleg, der ihn wörtlich nennt; sonst ersetzen oder streichen.
   Anlage 99.1 über den Index der Meldung öffnen (Paket nennt ihn: `…/<accn>-index.htm`), nicht über die Hauptdatei der 8-K.
   **Kein vorgetäuschter Stand:** Konnten die neuen Zahlen nicht gelesen werden, bleiben `stand` und `datenstand` unverändert und
   der Ticker wird als „nicht geschafft“ gemeldet. `node products/aktie/producer/reel-fakten.mjs --basis <ref>` listet Dateien,
   in denen sich nur Datum und Belege geändert haben; sie gehen zurück in die Warteschlange. Meldet das Paket „SEC-Zahlen veraltet“
   (ausländische Emittenten), kommt der `datenstand` aus dem jüngsten gelesenen 20-F/40-F/6-K, nie aus dem Bündel.
4. **Recherchieren, je Aktie (neue Datei).** Zuerst die Quellen des Unternehmens: Jahresbericht (Form 10-K), Ergebnis-Mitteilung zum
   Geschäftsjahr, Investor-Relations-Seite; danach große Medien. Mindestens zwei Belege mit Adresse.
   - **Identität zuerst (Audit 08.12.2026):** Ticker, Firmenname und CIK der Aktiendatei müssen zum Emittenten der Belege
     passen. Nach Übernahme, Umbenennung oder Tickerwechsel (SUPN: seit 03.11.2026 Indivior unter neuem Namen, nicht mehr
     Supernus Pharmaceuticals) beschreibt eine alte Datei die falsche Firma: dann neu schreiben oder entfernen. Steht der
     Ticker in `quant/data/universe/cik-map.json` unter `successionGuard.pending`, erst klären.
   - **Zahlen** (Sparten-Umsatz, Sparten-Gewinn, Umsatzanteile) nur aus Bericht oder Mitteilung des Unternehmens, für das jüngste
     abgeschlossene Geschäftsjahr. Die Summe der Sparten muss zum Konzernumsatz der Aktiendatei passen
     (`discover/data/stocks/US_REAL/<T>.json`, `fundamentals.latest.annual.revenue`); weicht sie um mehr als 2 % ab, die Sparten weglassen.
     Nennt das Unternehmen keinen Sparten-Gewinn, `gewinn` bei allen Sparten weglassen. Nichts schätzen.
   - **Stärken und Risiken:** je drei, belegbar, beschreibend. Risiken stehen im Abschnitt „Risk Factors“ des Jahresberichts.
   - **Aktualität (Owner 09.12.2026: höchstens ein paar Wochen Verzug).** Außer dem Jahresbericht immer den jüngsten
     Quartalsbericht (10-Q: Lagebericht und neue Risiken) und alle 8-K seit dem Jahresbericht lesen
     (`https://data.sec.gov/submissions/CIK##########.json`, Liste `filings.recent`). Was seitdem geschah, gehört in den
     Text: Übernahmen und Verkäufe (abgeschlossen oder nicht), Umbenennung, Zukäufe, Werksschließungen, Chefwechsel,
     Kapitalerhöhungen, Börsen-Mindestkursverfahren, Fälligkeiten von Anleihen, Insolvenzantrag. Zeitform prüfen: nichts im
     Präsens, das abgeschlossen ist. Ein Risiko, das sich erledigt hat, ersetzen. Sparten und Geldquellen bleiben beim
     jüngsten Geschäftsjahr; laufende Zahlen aus dem 10-Q dürfen in Stärken/Risiken stehen, mit Zeitraum.
   - **`datenstand`** (Pflicht): Periodenende des jüngsten berücksichtigten 10-Q oder 10-K (JJJJ-MM-TT), z. B. `2026-09-30`.
     Die Warteschlange vergleicht ihn mit den SEC-Meldungen; nur eintragen, was wirklich gelesen wurde.
   **Abrufe nach außen:** nie Projektname, Nutzername oder E-Mail in Kennung, Adresse oder Inhalt (auch nicht als User-Agent bei der SEC;
   deren Texte kommen aus dem Workflow unter 4c). Antwortet eine Seite mit 403 oder Bezahlschranke: andere Quelle nehmen, nicht mit
   anderer Kennung noch einmal versuchen. `original` nur wörtlich aus einer Stelle, nie aus mehreren Abrufen zusammengesetzt.
4b. **Geschäftsmodell, Burggraben, Zuletzt passiert (Owner 12.12.2026: je Aktie einzeln recherchiert, keine Vorlage je Branche).**
   Gilt für neue Dateien und für den Auftrag „erweitern“ (bestehende Datei: nur diese drei Felder ergänzen, dazu die Stärken
   prüfen, ob sie zum Fall passen; sonst nichts ändern, `stand` auf heute, `datenstand` bleibt).
   Pflichtlektüre je Firma: Jahresbericht (10-K Item 1 „Business“ mit den Abschnitten Competition, Customers, Intellectual
   Property/Patents, Regulation; ausländisch 20-F Item 4) und der jüngste Quartalsbericht. Was dort nicht steht oder sich nicht
   mit einer Zahl stützen lässt, kommt nicht hinein.
   - **`geschaeft`**: genau drei Schritte `{icon, titel, text}`, z. B. „Wer zahlt“ → „Wofür“ → „Wie oft / wie das Geld fließt“
     (einmaliger Verkauf, Abo, Gebühr je Vorgang, Zinsen, Miete, Lizenz). Quelle: Item 1 und die Erlös-Erläuterung (Revenue
     Recognition) im Anhang. `beleg`: Nummern der Belege in `belege` (ab 0).
   - **`burggraben.fall`** – eine Entscheidung je Firma, im Zweifel der schwächere Fall:
     - `klar`: Der Bericht beschreibt einen konkreten Schutz **und** Zahlen stützen ihn über mehrere Jahre (z. B. Marktanteil,
       Bruttomarge deutlich über den genannten Wettbewerbern, Kundenbindung in Zahlen, installierte Basis, Patentlaufzeit eines
       zugelassenen Hauptprodukts bis Jahr X). `arten` 1–2 aus `netzwerk`, `wechselkosten`, `marke`, `kosten`, `lizenz`.
       `vergleich`: 2–3 Wettbewerber, die der Bericht, die Firma in einer Präsentation, eine Behörde oder ein großes Medium nennt (mit Beleg), je ein Satz, was sie
       anders machen. Kein Wettbewerber erfunden, keiner aus dem Gedächtnis.
     - `nische`: Vorsprung nur in einem begrenzten Markt (Region, Spezialprodukt, wenige Anbieter), belegt. `arten` 0–2,
       `vergleich` 1–3 optional.
     - **Schweigt der Bericht, ist das kein Beleg für „keiner“ (Probelauf 12.12.2026: Apple, Microsoft, Adobe).** Jahresberichte
       nennen aus Haftungsgründen oft weder Schutz noch Wettbewerber, und „minority market share“ oder „aggressive pricing“ der
       anderen widerlegt keinen Schutz. Dann weiter belegen: Ergebnis-Mitteilungen und Präsentationen der Firma (installierte
       Basis, Abo-Anteil, Kundenbindung, Marktanteil), dazu große Medien oder Kartell-/Regulierungsbehörden für Wettbewerber
       und Marktanteile. Zahlen über mehrere Jahre zählen: Bruttomarge, operative Marge, wiederkehrender Umsatz.
       `klar`, wenn sich der Mechanismus so mit Beleg benennen lässt; sonst `nische`.
     - `keiner`: Der Bericht beschreibt Preiswettbewerb („compete primarily on price“, austauschbares Produkt, Rohstoff),
       oder die Firma hat noch kein zugelassenes/verkauftes Hauptprodukt (Biotech in Studien, Explorer ohne Förderung),
       **und** die Zahlen widersprechen nicht (keine dauerhaft hohe Marge, kein hoher wiederkehrender Umsatz). Hohe Margen
       über Jahre mit `keiner` sind fast immer ein Recherchefehler. `arten` leer; `worauf`: 2–3 Punkte, wovon das Geschäft abhängt
       (bei Biotech: Studienphase und nächster Termin, Zulassung, wie lange das Geld laut Bericht reicht; bei Rohstoffen:
       Preis und Kosten je Einheit). Patente eines nicht zugelassenen Wirkstoffs sind kein Burggraben.
   - **`burggraben.satz`** erklärt zuerst in einfachen Worten, *warum* Kunden bleiben oder Wettbewerber es schwer haben
     (z. B. „Wer iPhone, Mac und Uhr nutzt, müsste beim Wechsel Apps und Daten umziehen“), und stützt das dann mit einer
     belegten Zahl. Eine bloße Zahlenreihe erklärt nichts. `vergleich.text` sagt, was der Wettbewerber anders macht
     (Angebot, Preislage, Region); ist nur die Rangfolge belegt, die Rangfolge mit Quelle und Jahr.
   - **Keine Vorwürfe:** Aussagen aus laufenden Verfahren (Klage, Ermittlung) nur zu Marktanteil oder Wechselaufwand und immer
     mit „laut <Behörde>-Klage“; nie Vorwürfe über Absprachen, Preisverhalten oder Fehlverhalten.
   - Der Satz nennt etwas, das nur auf diese Firma zutrifft (Produkt, Zahl, Jahr). Verboten sind Floskeln ohne
     Tatsache („hohe Eintrittsbarrieren“, „starke Marke“, „führender Anbieter“) – außer mit Zahl und Beleg.
   - **Stärken passen zum Fall:** Bei `keiner` oder `nische` keine Stärke, die einen breiten Schutz behauptet. „Marktführer“ nur
     mit belegtem Marktanteil. Das Reel wählt den Titel der Stärken-Folie nach dem Fall.
   - **`zuletzt`**: 1–3 wesentliche Ereignisse der letzten sechs Monate, nur aus Pflichtmeldungen (8-K Item 1.01, 1.03, 2.01,
     2.02, 3.01, 5.02; 6-K; Zulassungsbescheid laut Firmenmitteilung) `{datum, art, text, beleg}`, `art` aus `uebernahme`,
     `verkauf`, `chefwechsel`, `ergebnis`, `zulassung`, `boerse`, `sonstiges`. Keine Gerüchte, keine Analystenmeinung, keine
     Kursbewegung. Das Reel blendet Einträge nach 183 Tagen selbst aus. Nichts Wesentliches passiert: Feld weglassen.
   - **Wortwahl:** Die Prüfung sperrt auch beschreibend gemeinte Wörter wie „kaufen“, „verkaufen“, „Chance“: „bestellen“,
     „Abnehmer“, „Anbieter“, „Absatz“ nehmen.
   - **Gegenprüfung:** Jede Datei mit `fall: "klar"` liest ein zweiter Unteragent gegen ihre Belege (Fall, Arten, Wettbewerber,
     Zahl im Satz). Hält etwas nicht, wird der Fall herabgestuft oder die Aussage gestrichen.
4c. **Warum? (Owner 23.12.2026: für alle Aktien, immer zum jüngsten Bericht).** Pflicht bei jeder Datei, die angefasst wird
   (`reel-check` und `reel-europa --check` melden es ab Stand 03.01.2027). Erklärt, *warum* sich die jüngsten Zahlen verändert haben.
   - **`warum.periode`** = `datenstand`, bei Auslandsfirmen auch ein jüngeres Quartal aus einem 6-K (nie älter). Neuer Bericht heißt neue
     Gründe; die Prüfung lehnt alte ab. Das Reel blendet die Szene 270 Tage nach dem Periodenende selbst aus. **Jeder Aktualisierungslauf**
     holt deshalb `node products/aktie/producer/reel-queue.mjs --warum-alt` (Periodenende über 150 Tage her), gibt die Liste als `tickers`
     an `modus=stories` (unten) und schreibt überall, wo `neuer` gemeldet wird, die Gründe zum neuen Periodenende (`stichtag`) neu.
   - **`warum.punkte`** (1–3, `{icon, frage, antwort, original, beleg}`): Frage mit „Warum …?“ (höchstens 48 Zeichen) zu dem, was sich am
     stärksten verändert hat (Umsatz, Marge, Gewinn oder Verlust, Investitionen, Schulden). Antwort (höchstens 150 Zeichen) mit dem
     Grund **der Firma** und, wenn Platz ist, einer Zahl mit Vergleich. Beispiel: „Warum stieg die Bruttomarge?“ → „Mehr teure
     KI-Systeme im Verkaufsmix: 74,8 % nach 73,4 % im Vorjahresquartal.“
   - **`original`** (Pflicht): der Satz der Firma mit dem Grund, wörtlich und ungekürzt im Sinn (höchstens 420 Zeichen); wird nicht gezeigt.
     `reel-check` lehnt Gründe ohne Wortlaut ab. Einschränkungen im selben Satz („partially offset by …“) nicht verschweigen, wenn sie den
     Grund umdrehen. Gilt eine Aussage nur für einen Teil (USA, eine Sparte), steht das in der Antwort.
   - **Quelle des Grunds:** Lagebericht (MD&A) im 10-Q/10-K, Ergebnis-Mitteilung, Aktionärsbrief, Quartalsmitteilung. Nur Gründe, die
     dort wörtlich stehen („due to“, „driven by“, „primarily“). Nie selbst folgern, nie eine Analystenmeinung, keine Kursbewegung.
     Nennt die Firma nur Zahlen ohne Grund, die Frage weglassen. Gibt es gar keinen Grund: `warumOffen` mit einem Satz statt `warum`.
   - **`warum.zitat`** (freiwillig, höchstens eins; `{text, original, sprecher, rolle, datum, beleg}`): ein Satz der Firmenleitung aus der
     Telefonkonferenz, der etwas erklärt. Im Netz recherchieren, **ohne Firecrawl**: Mitschrift oder Redetext auf der
     Investor-Relations-Seite, sonst ein frei lesbares großes Medium oder zwei unabhängige
     Mitschriften mit gleichem Wortlaut. `text` = deutsche Übersetzung
     (höchstens 160 Zeichen), `original` = Wortlaut (höchstens 260). Nur ein Satz, nie ganze Passagen (die Mitschriften sind geschützt).
     Nur gelesene Seiten, keine Suchtreffer-Vorschau; keine Sperren oder Bezahlschranken umgehen. Nichts gefunden: Feld weglassen.
     Prognosen der Firma nur mit „Nvidia erwartet …“, nie als unsere Aussage.
   - **Quellen in Serie (ohne Einzelabruf):** USA: Workflow `firecrawl-fiscal-test.yml`, `modus=stories` (`tickers` leer = alle; SEC, 0 Credits):
     `scripts/filings/stories.mjs` liefert je Aktie die wörtlichen Begründungssätze aus Bericht und Mitteilung und meldet `neuer`, wenn die SEC
     jüngere Zahlen führt als die Story (auch 6-K: Periodenende aus dem Text). Europa: `node scripts/filings/europa.mjs --out=<Datei> [--tickers=…]` liest die Mitteilungen aus `belege`.
     Aus diesen Sätzen schreiben, den Satz als `original` übernehmen; nur wenn nichts Brauchbares dabei ist, einzeln recherchieren.
   - **Nachholen:** Ohne Auftrag kommt `warum` mit dem nächsten Bericht jeder Firma dazu. Auftrag „Warum nachholen“:
     `node products/aktie/producer/reel-queue.mjs --ohne-warum --n <Anzahl>`; nur dieses Feld und seine Belege ergänzen. `stand` und
     `datenstand` bleiben (sonst übersieht `--ereignisse` Meldungen dazwischen); gibt es schon einen neueren Bericht, Schritt 3 nehmen.
   - **Rolle** kurz und neutral: „CEO“, „CFO“. Beispiele: NVDA (mit Zitat), TSLA (ohne).
5. **Schreiben.** Felder wie in der Vorlage. Der Hook ist ein Satz, der überrascht und stimmt (höchstens 90 Zeichen, ein Wort
   darf mit `*Sternen*` hervorgehoben sein). Die Schätzfrage fragt nach einer Zahl von 0 bis 100, die überrascht. Icons nur aus
   `VUReel.ICONS`. Ton: einfach, konkret, kein Hype. Keine Empfehlung, kein Kursziel, keine Aussage über den künftigen Kurs.
6. **Prüfen.** `node products/aktie/producer/reel-check.mjs <T …>` (Schema, Sparten, Faktenprüfung gegen die SEC-Zahlen: Datenstand,
   Geldquellen, Margen-Schätzfrage), `node products/aktie/producer/reel-klassen.mjs` (eine Firma, ein Inhalt), dann
   `node products/aktie/producer/build-reel-index.mjs` (prüft jede Datei, schreibt das Verzeichnis), dann
   `node --test products/aktie/tests/reel.test.mjs core/tests/state/reel-fakten.test.mjs` (der zweite prüft den ganzen Bestand
   gegen die SEC-Zahlen; im PR blockiert er, sobald Reel-Inhalte berührt sind, im Zeitplan meldet er per Issue `pipeline-alarm`).
   Jede Zahl der Datei noch einmal gegen ihren Beleg lesen.
   Wer AMZN oder TSLA ändert (oder `aktie/reel.js`/`reel.css`): `node landing/scripts/reels.mjs`, denn die Website
   www.visionuniverse.de zeigt diese beiden Reels mit demselben Player (`landing/web/reel/`, Test `core/tests/www-reels.test.mjs`).
7. **Veröffentlichen.** Ein Commit, ein PR „Reel-Inhalte: <Ticker …>“, Label `merge-bereit`.

## Europa (deutsche und europäische Aktien, 21.12.2026)

- **Datei und Kennung:** `aktie/reel-content/europa/<Kürzel>.json`, Kürzel mit Börsensuffix wie im Europa-Universum, in Insights
  und der Watchlist (`SAP.DE`, `ALV.DE`, `AIR.PA`), dazu `"securityId"` aus `discover/data/europe/catalog.json` (`ref_SAP_DE_XETR`).
- **Wählen:** `node products/aktie/producer/reel-europa.mjs --plan --n <Anzahl>` (DAX zuerst, dann MDAX, TecDAX, SDAX,
  EURO STOXX 50, je Gruppe nach Börsenwert). Aktualisieren: `reel-europa.mjs --veraltet` (steht auch in
  `reel-queue.mjs --veraltet --json` unter `europa`).
- **Quellen statt SEC:** Geschäftsbericht bzw. Ergebnis-Mitteilung zum Geschäftsjahr (Sparten), jüngste Quartalsmitteilung bzw.
  Halbjahresbericht (Datenstand), Ad-hoc-Mitteilungen seit dem Jahresbericht (für `zuletzt`); alles von der Investor-Relations-Seite.
  `datenstand` = Periodenende des jüngsten gelesenen Berichts (Quartal, Halbjahr oder Geschäftsjahr).
- **Vollständig wie US (Owner 21.12.2026):** Europa wird behandelt wie eine neu aufgenommene US-Aktie, ohne Sonderregeln.
  `geschaeft`, `segmente`, `burggraben`, `zuletzt` und `warum` (Schritt 4c) sind Pflicht (`--check` meldet fehlende Felder). Liegen nur
  Neunmonatszahlen vor, nimm für die Sparten das letzte volle Geschäftsjahr.
- **Nur ein Segment:** Dann die berichtete Aufteilung nach Produkten, Erlösarten oder Regionen nehmen; gibt es auch die nicht,
  `"ohneFelder": {"segmente": "<Grund in einem Satz>"}` (ebenso `zuletzt`, wenn in sechs Monaten nichts gemeldet wurde).
- **Auslassen:** Mantel, Fonds, insolvent ohne Geschäft, nicht mehr gehandelt → Eintrag mit Grund in
  `products/aktie/producer/reel-ausgelassen-europa.json` statt Datei; `--plan` überspringt ihn.
- **Zwei Gattungen** (Stamm/Vorzug, A/B): eine Recherche, gleicher Inhalt in beiden Dateien, nur `ticker` und `securityId` je Gattung.
- **Währung:** `segmente.einheit` in der Berichtswährung: „Mrd. €“ oder „Mio. €“, bei Dollar-Berichtern (z. B. QIAGEN) „Mrd. $“, sonst „Mrd. £“, „Mrd. CHF“, „Mrd. SEK“, „Mrd. DKK“, „Mrd. NOK“ (Zahl wie im Bericht, nicht umrechnen).
  Die Sparten-Summe muss zum Konzernumsatz der Europa-Aktiendatei passen (Fiscal.ai, ±2 % wie US); bei Banken und Versicherern
  (Erträge, Beiträge statt Umsatz) und bei Sparten vor Konsolidierung stattdessen `segmente.ohneSummenabgleich` mit einem Satz Grund. Sparten-Gewinn nur, wenn die Firma ihn je Sparte nennt (z. B. bereinigtes EBIT/EBITDA; im Text so benennen).
- **Prüfen:** `node products/aktie/producer/reel-europa.mjs --check <Kürzel …>`, dann `--index`, dann
  `node --test products/aktie/tests/reel-europa.test.mjs products/aktie/tests/reel.test.mjs`. Die US-Werkzeuge (`reel-check`,
  `reel-fakten`, `reel-klassen`, `build-reel-index`) gelten für Europa nicht.

Nicht nehmen: Zahlen, die nur ein Dritter nennt; Vorwürfe gegen Personen; alles, was sich nicht belegen lässt. Lieber eine
Szene weniger (Feld weglassen) als eine unbelegte Zahl.

## Englisch

Für die Firmen in `aktie/en/` gibt es eine englische Fassung. Ein geänderter deutscher Text fällt dort von selbst auf Deutsch
zurück. Nach dem Schreiben deshalb `node scripts/lang/firms.mjs stale <Kürzel …>`; ist etwas offen, mit `open`, Übersetzung und
`pack` nachziehen (`scripts/lang/README.md`).
