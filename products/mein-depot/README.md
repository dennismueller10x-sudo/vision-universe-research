# Mein Depot (`/mein-depot/`)

Intern, `noindex`, nicht im Menü (Stand 01.01.2027). Screenshot oder Antippen → Tagesbewegung, Durchsicht durch ETFs und Fonds, Kosten, Fonds-Check.

- **Bleibt auf dem Gerät.** Texterkennung (`mein-depot/ocr/`, tesseract.js, Apache-2.0) läuft im Browser, auch im Flugmodus. Gespeichert werden nur Kennung und Prozent (`localStorage`, `vu-mein-depot-v1`). Beträge dienen nur der Umrechnung in Prozent.
- **Keine Einzelabrufe je Wert.** `data.json` und `logos.json` sind für alle gleich; ein Abruf je Aktie oder Logo würde das Depot verraten. Erst ein Tippen auf einen Wert öffnet dessen Seite.
- **Daten** baut `producer/build-data.mjs` beim Release (`scripts/vu2/build-release.mjs`) aus Suchindex, veröffentlichten Tagesreihen und ETF-Welt. Kein eigener Datenlauf, kein Artefakt im Repository.
- **Fonds** stehen in `producer/fonds.json`, je Wert mit Quelle und Stand. Fehlendes ist `null` und wird als „keine Angabe“ gezeigt.
- **Fondsprüfung 01.01.2027 (20 verbreitete Fonds).** Kosten sind für alle 20 in Anbieterdokumenten belegt. Aufgenommen sind nur die fünf DWS-Fonds, deren Basisinformationsblatt frei beim Anbieter liegt (`download.dws.com/product-documents/<ISIN>/KID/DE/DE`). Bei 14 Fonds kam das Dokument vom Spiegel finanzfluss (gewerbliche Nutzung nur mit Zustimmung), bei einem von einer Versicherung. Renditen und Top 10 fehlen bewusst: Mehrere Anbieter verlangen für die Weiterverwendung eine Zustimmung. Ausbau braucht Zustimmung oder einen lizenzierten Datenlieferanten.
- **Lesarten.** Ein Kurs zählt zum Tag, wenn er höchstens vier Kalendertage hinter dem neuesten liegt; die Abdeckung steht dabei. Vergleichs-ETF ist der größte auf MSCI World, DAX oder STOXX Europe 600 und nur bei Fonds dieser Art; Mischfonds bekommen keinen. Beide Seiten rechnen mit 6 % vor Kosten.
- **Offen:** Tageskurse der Fonds, Nutzungsrechte vor einer Veröffentlichung, Rechtstext zum Datenschutz.
