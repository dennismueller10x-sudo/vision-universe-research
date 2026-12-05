# Report Studio · Konzept „Dein Report. Auf Knopfdruck.“

Konzept vom 05.12.2026 (Owner-Auftrag): neben Aktienmagazin und Aktienreport ein dritter Weg, bei dem der Kunde Listen und
Ranglisten selbst zusammenstellt und als PDF im Heft-Design ausgibt. Klickbarer Prototyp mit echten Daten (Stand 04.12.2026).
**Noch nicht freigegeben, kein Produktcode.** Präsentation im Hochformat: `praesentation/` (PDF `praesentation/Report-Studio-Konzept.pdf`).

Ansehen: `python3 -m http.server 8811 --directory docs/design/report-studio-2026-12`, dann `http://127.0.0.1:8811/`.

| Datei | Zweck |
|---|---|
| `index.html`, `studio.js`, `studio.css` | Prototyp: Bibliothek, Baukasten (fünf Schritte), Treffer, PDF-Ansicht (A4 hoch). Ohne Abhängigkeiten. |
| `data.js` | Eingefrorener Datenschnappschuss, erzeugt von `build-data.mjs` aus dem Screener-Universum (lokal mit `node products/screener/producer/build-universe.mjs --out=<tmp>` gebaut) und den Discover-Reihen. 2.567 von 5.031 Titeln (ab 300 Mio. $ Börsenwert), 78 Discover-Listen (je die ersten 30). |
| `aufnahmen.mjs` | Beispiel-PDFs und Bildschirmfotos (Playwright), meldet Überlauf je PDF-Seite. `--out=<ordner>`. |
| `beispiel/*.pdf` | Zwei Beispiel-Reports: Nasdaq-100 (KGV und KUV im Jahresvergleich), Fallen Angels. |
| `praesentation/` | Konzeptpräsentation, zehn A4-Seiten hoch (`index.html`, `pdf.mjs` rendert und prüft). |

## Kern

- **Ein Report ist ein Rezept**, keine Datei: Grundmenge (alle US-Aktien, Index, Discover-Liste, Watchlist), Bedingungen, bis zu
  sechs Kennzahlen, Sortierung, Umfang, Seiten. Im Prototyp 280 bis 420 Zeichen, als Adresse teilbar (`#/r/<rezept>`).
- **Gerechnet wird im Browser** auf dem gemeinsamen Datenstand des Abends. Je Kunde wird kein Report, kein PDF und keine
  Trefferliste gespeichert; „Meine Reports“ ist eine Liste von Rezepten (Prototyp: `localStorage`, Produkt: Konto, wie die Watchlist).
- **Das PDF entsteht im Gerät** über die Druckfunktion, im Design von `docs/publishing/system/mag.css` (Weiß, Schwarz, Neongrün,
  Inter; keine Verläufe, keine Schatten). Seitentypen: Deckblatt, Grafiken, Tabelle (22 Zeilen je Seite), Steckbriefe, Regeln.
- **Das PDF trägt sein Rezept als Link** („In der App öffnen“, „Neu berechnen“); jeder Aktienname führt zu `/aktie/#/<T>`.
  Die Zieladresse `/reports/studio/` gibt es noch nicht.
- **Wortwahl** nach `docs/legal/WORTWAHL.md`: Trefferliste nach eingestellten Regeln, keine Empfehlung, kein Kursziel; Plus als
  grüne, Minus als schwarze Pille (Heft-Regel); Bewertungsänderungen neutral mit Pfeil.

## Bekannte Grenzen des Prototyps

- **Quant-Gesamtwert fehlt**: `factorPublication.compositeAllowed` ist `false` (Quant V2 nicht aktiv). Filterbar sind die sechs
  Einzelfaktoren. Es wird kein Gesamtwert gebildet.
- **„KGV/KUV vor einem Jahr“ ist eine eigene Rechnung** (`build-data.mjs`): Kennzahl × (1 + Wachstum TTM) / (1 + Kurs 1 Jahr),
  ohne Veränderung der Aktienzahl, nur bei Wachstum zwischen −75 % und +300 %. Im PDF als „eigene Rechnung“ markiert. Für das
  Produkt rechnet der Screener-Erzeuger den Wert aus Berichts- und Kurshistorie (eigener PR mit Vorher/Nachher).
- **Kurse im PDF**: Für Aktienreports gilt „Tiingo-Kursniveaus nicht weitergeben“ (HANDBUCH §8). Die Spalte „Kurs“ im PDF ist
  deshalb vor einem Start zu klären (Vorschlag: nur in der App).
- **Datenqualität**: Ausreißer aus dem Universum erscheinen unverändert (z. B. BKNG mit KGV 0,9 am 04.12.2026).
- Die Aussage „Alleinstellungsmerkmal“ ist nicht geprüft; ein Wettbewerbsvergleich steht aus.

## Weg ins Produkt (Vorschlag)

1. Bibliothek und PDF als Produkt `reports` (`products/reports/module.json`, Route `/reports/`), liest `screener`-Universum und
   Discover-Reihen; Schaltfläche „Als Report“ an Discover-Listen.
2. Baukasten, „Meine Reports“ im Konto, Einstieg aus Quant, Screener, Watchlist. Kennzahlen aus `screener/engine/fields.js`
   statt der eigenen Liste in `studio.js`.
3. Zeitvergleich exakt im Nachtlauf. 4. Report-Abo per E-Mail (Pro).
