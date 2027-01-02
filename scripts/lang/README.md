# Englische Oberfläche pflegen

Die Seiten bleiben deutsch geschrieben. `assets/vu-lang.js` übersetzt auf Englisch, was auf dem Bildschirm steht; auf Deutsch lädt nichts davon.

- **Neuer oder geänderter Text:** `node scripts/lang/scan.mjs /discover/` (Server: `node scripts/ci/static-server.mjs --port=8765`) zeigt, was deutsch bliebe. Übersetzungen als `{ "Deutsch": "Englisch" }` mit `node scripts/lang/add.mjs <modul> datei.json` eintragen. `{x}` steht für einen beliebigen Teil (Zahl, Name, bekannter Text); `{2}` im Englischen setzt den zweiten Teil ein.
- **Firmentexte:** `node scripts/lang/firms.mjs open de.txt NKE …`, übersetzen (gleiche Nummern), `pack de.txt en.txt`, danach `list`. Geänderte deutsche Texte fallen von selbst auf Deutsch zurück; `stale` zählt sie.
- **App-Bilder:** `node scripts/lang/bilder.mjs` baut `assets/en/` (Startseite, Bereiche), `landing/scripts/app-bilder-en.mjs` die Bilder der Website. Fehlt ein Bild, erscheint das deutsche.
- **Nur auf Deutsch:** Vorsorge, Insights, News, Magazin, Rechtstexte, Bestellweg. Dort steht auf Englisch ein Hinweis.
- Test: `core/tests/vu-lang.test.mjs`.
