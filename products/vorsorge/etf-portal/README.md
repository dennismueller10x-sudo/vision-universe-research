# ETF-Portal (intern, Forschung)

Internes Portal für das Altersvorsorgedepot: ETF-Suche, Detailseite, Depot-Röntgen (Bestände mehrerer ETFs zusammengerechnet, mit Quant-Faktoren und Geschäftszahlen), Vergleich zweier ETFs, AV-Depot-Rechner.

- `build.mjs <sammler-dir> <out-dir>` baut aus den privaten Daten des ETF-Sammlers (`scripts/vorsorge/etf-collector.mjs`) die Dateien `etfs.json`, `firmen.json` und `h/00..63.json`. Erwartet die ISIN-Liste der LS Exchange (Handelbarkeit bei Trade Republic) unter dem Pfad im Skript.
- `norm.mjs` vereinheitlicht Länder- und Branchennamen der Anbieter.
- `index.html` ist die Seite; sie lädt die gebauten Dateien relativ.

Die gebauten Daten enthalten Wertentwicklung und Anbieterdaten und gehören nicht ins öffentliche Repo. Öffentliche Wertentwicklung braucht die Owner-Freigabe.
Quant: Der Gesamt-Score ist gesperrt (`QUANT_V2_NOT_ACTIVE`); das Portal zeigt den Mittelwert der Faktor-Scores (`profileMean`) und die sieben Faktoren.
