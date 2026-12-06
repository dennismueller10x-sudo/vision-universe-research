# Report Studio · Konzept 2 „Teleskop“

Konzept vom 05./06.12.2026 (Owner-Auftrag): neben Aktienmagazin und Aktienreport ein dritter Weg, bei dem der Kunde Listen und
Ranglisten selbst zusammenstellt und als PDF im Heft-Design ausgibt. Klickbarer Prototyp mit echten Daten (Stand 04.12.2026).
**Noch nicht freigegeben, kein Produktcode.** Präsentation im Hochformat: `praesentation/` (PDF `praesentation/Report-Studio-Konzept.pdf`).

Entwurf 1 (Bibliothek und Baukasten mit fünf Schritten) fand der Owner am 06.12.2026 „zu technisch“. Entwurf 2 ersetzt die
Oberfläche durch das **Teleskop**; der Baukasten bleibt als Profi-Modus (`profi.html`). Rechenkern und PDF sind dieselben.

Ansehen: `index.html` direkt im Browser öffnen (lädt nichts nach, ein Server ist nicht nötig).

| Datei | Zweck |
|---|---|
| `index.html`, `teleskop.js`, `teleskop.css` | Teleskop: Start (Frage des Tages, Würfeln, fertige Sternbilder, Sammlung, Entdecker-Pass), Linsen, Sternbild, PDF. |
| `profi.html`, `studio.js`, `studio.css` | Profi-Modus (Baukasten aus Entwurf 1) und gemeinsamer Kern: Kennzahlen, Rezept, Rechnen, PDF-Seiten (A4 hoch). Mit `window.VUR_EMBED` stellt `studio.js` nur den Kern als `window.VUR` bereit. |
| `data.js` | Eingefrorener Datenschnappschuss, erzeugt von `build-data.mjs` aus dem Screener-Universum (lokal mit `node products/screener/producer/build-universe.mjs --out=<tmp>` gebaut) und den Discover-Reihen. 2.567 von 5.031 Titeln (ab 300 Mio. $ Börsenwert), 78 Discover-Listen (je die ersten 30). |
| `aufnahmen-teleskop.mjs`, `aufnahmen.mjs` | Bildschirmfotos und Beispiel-PDFs (Playwright) für Teleskop und Profi-Modus; melden JS-Fehler und Überlauf je PDF-Seite. `--out=<ordner> --base=file://<pfad zu diesem Ordner>`. |
| `beispiel/*.pdf` | Beispiel-Reports: `teleskop-nasdaq-100.pdf` (mit Sternbild auf dem Deckblatt), aus dem Profi-Modus Nasdaq-100 und Fallen Angels. |
| `praesentation/` | Konzeptpräsentation, zehn A4-Seiten hoch (`index.html`; `pdf.mjs` rendert und prüft, gleiche Schalter). |

## Leitidee

- **Jede Aktie ist ein Stern.** Der Himmel zeigt alle 2.567 Titel, Sektoren als Haufen, Größe nach Börsenwert.
- **Linsen statt Filter.** Eine Linse ist eine Bedingung in Alltagssprache („Umsatz wächst“, „KGV gesunken“) mit drei Stärken
  (locker, mittel, streng). 20 Linsen unter fünf Fragen; jede zeigt vorab, wie viele Sterne blieben.
- **Das Ergebnis ist ein Sternbild**: ein aus den Treffern erzeugtes Bild, das in der Sammlung und auf dem PDF-Deckblatt steht.
- **Blickwinkel statt Spaltenwahl**: sechs feste Kennzahlen-Sätze (Bewertung, Jahresvergleich, Wachstum, Qualität, Kurs, Quant-Faktoren).
- **Spielfreude**: laufender Zähler, Trennschärfe-Anzeige (beschreibt die Größe der Liste, nicht ihre Güte), Würfeln, Frage des
  Tages, Sammlung, Entdecker-Pass mit acht Stempeln und drei Rängen.
- **Grenze der Spielelemente:** Belohnt wird das Erkunden des Werkzeugs, nie ein Kauf, Verkauf oder eine Rendite; keine
  Bestenlisten, keine Serien, kein Zeitdruck. Das App-Konzept 2 hatte Stufen und Abzeichen zurückgestellt; ob der Pass kommt,
  entscheidet der Owner.

## Kern (unverändert)

- **Ein Report ist ein Rezept**, keine Datei. Das Teleskop speichert nur seine Einstellung (Ort, Linsen mit Stärke, Blickwinkel,
  Anzahl, Titel; im Link 78 bis 155 Zeichen, `#/s/…`, `#/e/…`) und bildet daraus das Rezept des Profi-Modus (280 bis 420 Zeichen).
- **Gerechnet wird im Browser** auf dem gemeinsamen Datenstand des Abends. Je Kunde wird kein Report, kein PDF und keine
  Trefferliste gespeichert; Sammlung und Stempel sind Einstellungen (Prototyp: `localStorage`, Produkt: Konto, wie die Watchlist).
- **Das PDF entsteht im Gerät** über die Druckfunktion, im Design von `docs/publishing/system/mag.css` (Weiß, Schwarz, Neongrün,
  Inter). Seitentypen: Deckblatt, Grafiken, Tabelle (22 Zeilen je Seite), Steckbriefe, Regeln.
- **Das PDF trägt sein Rezept als Link**; jeder Aktienname führt zu `/aktie/#/<T>`. Die Zieladresse `/reports/studio/` gibt es noch nicht.
- **Wortwahl** nach `docs/legal/WORTWAHL.md`: Trefferliste nach eingestellten Regeln, keine Empfehlung, kein Kursziel; Linsen
  beschreiben Kennzahlen („Niedriges KGV“), sie werten nicht.

## Bekannte Grenzen des Prototyps

- **Quant-Gesamtwert fehlt**: `factorPublication.compositeAllowed` ist `false` (Quant V2 nicht aktiv). Es gibt Linsen für
  Einzelfaktoren, kein Gesamtwert wird gebildet.
- **„KGV/KUV vor einem Jahr“ ist eine eigene Rechnung** (`build-data.mjs`): Kennzahl × (1 + Wachstum TTM) / (1 + Kurs 1 Jahr),
  ohne Veränderung der Aktienzahl, nur bei Wachstum zwischen −75 % und +300 %. Im PDF als „eigene Rechnung“ markiert. Für das
  Produkt rechnet der Screener-Erzeuger den Wert aus Berichts- und Kurshistorie (eigener PR mit Vorher/Nachher).
- **Kurse im PDF**: Für Aktienreports gilt „Tiingo-Kursniveaus nicht weitergeben“ (HANDBUCH §8); vor einem Start zu klären.
- **Datenqualität**: Ausreißer aus dem Universum erscheinen unverändert (z. B. BKNG mit KGV 0,9 am 04.12.2026).
- Die Aussage „Alleinstellungsmerkmal“ ist nicht geprüft; ein Wettbewerbsvergleich steht aus. „Teleskop“ ist ein Arbeitstitel.

## Weg ins Produkt (Vorschlag)

1. Teleskop und PDF als Produkt `reports` (`products/reports/module.json`, Route `/reports/`), liest `screener`-Universum und
   Discover-Reihen; Knopf „Im Teleskop ansehen“ an Discover-Listen.
2. Sammlung (und Pass) im Konto, Einstieg aus Quant, Screener, Watchlist. Kennzahlen aus `screener/engine/fields.js` statt der
   eigenen Liste in `studio.js`.
3. Zeitvergleich exakt im Nachtlauf. 4. Report-Abo per E-Mail (Pro).
