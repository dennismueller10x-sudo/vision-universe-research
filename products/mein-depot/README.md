# Mein Depot (`/mein-depot/`)

Intern, `noindex`, nicht im Menü (Stand 01.01.2027). Screenshot oder Antippen → Tagesbewegung, Durchsicht durch ETFs, Kosten.

- **Bleibt auf dem Gerät.** Texterkennung (`mein-depot/ocr/`, tesseract.js, Apache-2.0) läuft im Browser, auch im Flugmodus. Gespeichert werden nur Kennung und Prozent (`localStorage`, `vu-mein-depot-v1`). Beträge dienen nur der Umrechnung in Prozent.
- **Keine Einzelabrufe je Wert.** `data.json` und `logos.json` sind für alle gleich; ein Abruf je Aktie oder Logo würde das Depot verraten. Erst ein Tippen auf einen Wert öffnet dessen Seite.
- **Daten** baut `producer/build-data.mjs` beim Release (`scripts/vu2/build-release.mjs`) aus Suchindex, veröffentlichten Tagesreihen und ETF-Welt. Kein eigener Datenlauf, kein Artefakt im Repository.
- **Nur Aktien und ETFs (Owner 02.01.2027).** Aktive Fonds sind nicht dabei: Mehrere Anbieter verlangen für die Weiterverwendung ihrer Daten eine Zustimmung. Ein Fonds im Screenshot wird als nicht erkannt gemeldet.
- **Lesarten.** Ein Kurs zählt zum Tag, wenn er höchstens vier Kalendertage hinter dem neuesten liegt; die Abdeckung steht dabei.
- **Recht:** Datenschutz 3, AGB 2 und Risikohinweise seit `vu-recht-2027-01-02-1`. Nur beschreiben, nie vorschlagen (`docs/legal/EINORDNUNG.md`).
- **Offen:** Test mit echten Screenshots aus Banken-Apps, Anwaltsprüfung (N22 bis N24).
