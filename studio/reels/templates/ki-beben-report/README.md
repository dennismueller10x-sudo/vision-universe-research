# Vorlage „KI-Beben-Report" (Hauptvideo: der Report ist die Bühne)

Ein Heft läuft durchs ganze Video: Cover im ersten Bild, Daumenkino, dann blättert es zu den echten Seiten 7, 6, 15 und 17 und die Kamera zoomt hinein. Große Karten nennen die Zahl zur Seite.

- **Assets:** `assets/h-01.jpg` bis `h-20.jpg` aus dem veröffentlichten PDF (`pdftoppm -r 150 -jpeg`), dazu `explosion.jpg`, `inter-latin.woff2`, `logo-weiss.png` wie in `ki-beben-serie`.
- **Stützpunkte:** `PK` (Blättern) und `CK` (Kamera) in `composition.html`; `sfx.py` nutzt dieselben Zeiten für das Blättergeräusch.
- **Zeitplan:** `build_script.py` kennt sechs Szenen, weitere Abschnitte als Ereignis setzen (`hol`).
- **Aussprache:** „KI" im Sprechertext immer `Ka-Ih` schreiben. Aus „KI" oder „KI-Beben" macht die Stimme mal „Ka-Ei". Prüfen mit dem Lautmodell `facebook/wav2vec2-xlsr-53-espeak-cv-ft` (soll: `k a iː`), Whisper hört den Unterschied nicht.
- **Tempo:** `tighten.py … 1.18`.
- **„rund das 60-Fache":** Die Stimme sprach „rund um das"; das „um" ist aus der Aufnahme geschnitten. Wortzeiten aus `w.json` liegen bis 0,1 s zu früh, Schnitte darum mit dem Lautmodell prüfen.
