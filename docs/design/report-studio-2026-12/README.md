# Report Studio · Konzept 3 „Reports“

Konzept vom 05./06.12.2026 (Owner-Auftrag): neben Aktienmagazin und Aktienreport ein dritter Weg, bei dem der Kunde Listen und
Ranglisten selbst zusammenstellt und als PDF im Heft-Design ausgibt. Klickbarer Prototyp mit echten Daten (Stand 04.12.2026).
**Umgesetzt und live seit 06.12.2026** unter `/reports/` (Owner: Kopf-Entwurf 2 „Das Heft“); der Stand des Moduls steht in `docs/publishing/HANDBUCH.md` §11, dieser Ordner bleibt der Entwurf mit eingefrorenen Daten. Präsentation im Hochformat: `praesentation/` (PDF `praesentation/Report-Studio-Konzept.pdf`).

Entwurf 1 (Baukasten mit fünf Schritten) fand der Owner „zu technisch“, Entwurf 2 (Teleskop, Sternenhimmel) trug nicht und ist
entfernt. Entwurf 3 baut das Modul **im Rahmen und mit den Bausteinen des freigegebenen App-Konzepts 2**
(`docs/design/app-konzept-2-2026-11`): Kopf, Dock, Firmenlogos, Kurslinien, große Zahlen, Platzziffern, der Satz zum Antippen
aus dem Screener. Der Baukasten bleibt als Profi-Modus (`profi.html`). Rechenkern und PDF sind dieselben.

Ansehen: `index.html` direkt im Browser öffnen (lädt nichts nach außer Logos aus dem Repo, kein Server nötig).

| Datei | Zweck |
|---|---|
| `index.html`, `reports.js`, `reports.css` | Modul „Reports“: Start (Report des Tages, fertige Reports, Themen, Quant, Meine Reports), Bauen in einem Satz, Report (Podium, Rangliste, Sektoren), PDF. |
| `profi.html`, `studio.js`, `studio.css` | Profi-Modus (Baukasten aus Entwurf 1) und gemeinsamer Kern: Kennzahlen, Rezept, Rechnen, PDF-Seiten. Mit `window.VUR_EMBED` stellt `studio.js` nur den Kern als `window.VUR` bereit. |
| `pdf.css` | Das PDF (A4 hoch, Heft-Design), von App und Profi-Modus gemeinsam genutzt. |
| `data.js` | Eingefrorener Datenschnappschuss, erzeugt von `build-data.mjs` aus dem Screener-Universum (lokal mit `node products/screener/producer/build-universe.mjs --out=<tmp>` gebaut), den Discover-Reihen und den Discover-Kursreihen (je Aktie 32 Punkte Kursform über ein Jahr, ohne Kursniveau). 2.567 von 5.031 Titeln (ab 300 Mio. $ Börsenwert), 78 Discover-Listen (je die ersten 30). |
| `aufnahmen-app.mjs`, `aufnahmen.mjs` | Bildschirmfotos und Beispiel-PDFs (Playwright) für App und Profi-Modus; melden JS-Fehler und Überlauf je PDF-Seite. `--out=<ordner> --base=file://<pfad zu diesem Ordner>`. |
| `live.py` | Baut die Live-Seite in einen Ordner (`--out=<ordner>`): Logos als ein Bild, Navigation ohne Adresszeile, kein Drucken. Zum Veröffentlichen als durchklickbare Seite. |
| `beispiel/*.pdf` | Beispiel-Reports: `report-nasdaq-100.pdf` aus der App, aus dem Profi-Modus Nasdaq-100 und Fallen Angels. |
| `praesentation/` | Konzeptpräsentation, zehn A4-Seiten hoch (`index.html`; `pdf.mjs` rendert und prüft, gleiche Schalter). |

## Leitidee

- **Ein Modul der App, kein eigenes Werkzeug.** Logos aus `discover/logos/files`, Themen-Icons aus `assets/theme-icons.svg` (wie Discover), Kursformen aus
  `quant/data/market/discover-series`; Formensprache 1:1 nach dem App-Prototyp.
- **Kopf wie in den Live-Modulen** (Modul mit Unterzeile, KI, Bereiche, Suche); Zurück steht im Inhalt.
- **Start:** Report des Tages in drei Kopf-Entwürfen zum Umschalten (1 Live-Satz: der Satz rechnet vor den Augen und wechselt durch sechs Reports; 2 Das Heft: der Report als aufgefächertes Deckblatt; 3 Plakat; Entscheidung des Owners offen), darunter fertige
  Reports mit heutiger Trefferzahl, Themen, Quant-Einzelfaktoren, Meine Reports.
- **Bauen in einem Satz:** „Zeig mir Aktien aus [dem Nasdaq-100], bei denen [das KGV gesunken ist] und [der Umsatz wächst].“
  Grüne Wörter sind antippbar. 20 Bedingungen unter fünf Fragen, je drei Stärken (locker, mittel, streng); jede Auswahl zeigt
  vorab ihre Trefferzahl, die Trefferzahl läuft mit.
- **Report:** Titel, Trefferzahl, die ersten drei mit Platzziffer, Mediane, Rangliste mit Logo, Kurslinie und Kennzahl, sieben
  Blickwinkel (feste Kennzahlen-Sätze), Sektoren. Knöpfe: Als PDF, Anpassen, Merken.
- **Keine Stufen, Abzeichen oder Serien** (im App-Konzept 2 zurückgestellt). Lust machen laufende Zahl, Vorschau, Würfel und
  Report des Tages.

## Kern (unverändert)

- **Ein Report ist ein Rezept**, keine Datei. Die App speichert nur ihre Einstellung (Ort, Bedingungen mit Stärke, Blickwinkel,
  Anzahl, Titel; im Link 78 bis 155 Zeichen, `#/b/…`, `#/r/…`, `#/p/…`) und bildet daraus das Rezept des Profi-Modus (280 bis 420 Zeichen).
- **Gerechnet wird im Browser** auf dem gemeinsamen Datenstand des Abends. Je Kunde wird kein Report, kein PDF und keine
  Trefferliste gespeichert; „Meine Reports“ sind Einstellungen (Prototyp: `localStorage`, Produkt: Konto, wie die Watchlist).
- **Das PDF entsteht im Gerät** über die Druckfunktion, im Design von `docs/publishing/system/mag.css` (Weiß, Schwarz, Neongrün,
  Inter). Mit Firmenlogos und Kursform der ersten drei. Seitentypen: Deckblatt, Grafiken, Tabelle (22 Zeilen je Seite), Steckbriefe, Regeln.
- **Das PDF trägt sein Rezept als Link**; jeder Aktienname führt zu `/aktie/#/<T>`. Die Zieladresse `/reports/studio/` gibt es noch nicht.
- **Wortwahl** nach `docs/legal/WORTWAHL.md`: Trefferliste nach eingestellten Regeln, keine Empfehlung, kein Kursziel; Bedingungen
  beschreiben Kennzahlen („Niedriges KGV“), sie werten nicht.

## Bekannte Grenzen des Prototyps

- **Quant-Gesamtwert fehlt**: `factorPublication.compositeAllowed` ist `false` (Quant V2 nicht aktiv). Es gibt Bedingungen für
  Einzelfaktoren, kein Gesamtwert wird gebildet.
- **„KGV/KUV vor einem Jahr“ ist eine eigene Rechnung** (`build-data.mjs`): Kennzahl × (1 + Wachstum TTM) / (1 + Kurs 1 Jahr),
  ohne Veränderung der Aktienzahl, nur bei Wachstum zwischen −75 % und +300 %. Im PDF als „eigene Rechnung“ markiert. Für das
  Produkt rechnet der Screener-Erzeuger den Wert aus Berichts- und Kurshistorie (eigener PR mit Vorher/Nachher).
- **Kurse und Logos im PDF**: Für Aktienreports gilt „Tiingo-Kursniveaus nicht weitergeben“ (HANDBUCH §8). Die Kurslinien zeigen
  nur die Form ohne Skala; ob das genügt und ob Firmenlogos in ein weitergegebenes PDF dürfen, ist vor einem Start zu klären.
- **Datenqualität**: Ausreißer aus dem Universum erscheinen unverändert (z. B. BKNG mit KGV 0,9 am 04.12.2026).
- Die Aussage „Alleinstellungsmerkmal“ ist nicht geprüft; ein Wettbewerbsvergleich steht aus.

## Weg ins Produkt (Vorschlag)

1. Modul und PDF als eigenes Produkt (Route noch offen, `/reports/` ist von den Aktienreports belegt; Vorschlag `/reports/studio/`), liest `screener`-Universum und
   Discover-Reihen; Knopf „Als Report“ an Discover-Listen.
2. „Meine Reports“ im Konto, Einstieg aus Quant, Screener, Watchlist. Kennzahlen aus `screener/engine/fields.js` statt der
   eigenen Liste in `studio.js`.
3. Zeitvergleich exakt im Nachtlauf. 4. Report-Abo per E-Mail (Pro).

## Europa gemischt (Owner 21.12.2026)

Europa wird behandelt wie neu aufgenommene US-Aktien. „Alle Aktien“, die Sektoren und „Meine Watchlist“ zeigen US und Europa
gemischt; „Alle US-Aktien“ und „Alle Europa-Aktien“ (Reiter „Europa“, europäische Indizes, Börsenländer) bleiben als Option.
Damit ändern sich die bisherigen US-Reports auf diesen Grundmengen gewollt: Es kommen europäische Treffer dazu.
Die Reports-Dateien stehen nicht unter UI-Schutz (scripts/quality/ui-protection.mjs#effectiveLock); eine Schutzrevision ist
daher nicht möglich, die Änderung ist hier und im PR dokumentiert.

- Eine Basis für Beträge: Kurs und Börsenwert europäischer Aktien werden für Grenzen, Sortierung und Mediane mit genau einem
  EZB-Referenzkurs EUR/USD (europe.compare aus dem Screener-Bau, wie screener/engine/adapters.js) in US-Dollar verglichen;
  ohne Kurs nehmen sie an Beträgen nicht teil. Angezeigt werden sie weiter in Euro. Quoten (KGV, Margen, Renditen) sind
  währungsfrei. Die Mindestgröße 300 Mio. $ gilt umgerechnet auch für Europa.
- Gruppiert wird gemischt nach Sektor; europäische Aktien ohne Sektor stehen unter „Sonstige“, bis die Branchenzuordnung
  (discover/data/europe/classification.json) vorliegt.
