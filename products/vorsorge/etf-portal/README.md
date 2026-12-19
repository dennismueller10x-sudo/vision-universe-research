# ETF-Portal (intern, Forschung)

Internes Portal für das Altersvorsorgedepot: ETF-Suche, Detailseite, Depot-Röntgen (Bestände mehrerer ETFs zusammengerechnet, mit Quant-Faktoren und Geschäftszahlen), Vergleich zweier ETFs, AV-Depot-Rechner.

- `build.mjs <sammler-dir> <out-dir>` baut aus den privaten Daten des ETF-Sammlers (`scripts/vorsorge/etf-collector.mjs`) die Dateien `etfs.json`, `firmen.json` und `h/00..63.json`. Erwartet die ISIN-Liste der LS Exchange (Handelbarkeit bei Trade Republic) unter dem Pfad im Skript.
- `norm.mjs` vereinheitlicht Länder- und Branchennamen der Anbieter.
- `index.html` ist die Seite; sie lädt die gebauten Dateien relativ.

Die gebauten Daten enthalten Wertentwicklung und Anbieterdaten und gehören nicht ins öffentliche Repo. Öffentliche Wertentwicklung braucht die Owner-Freigabe.
Quant: Der Quant-Gesamtwert (`profileMean` aus `quant/data/product/factor-evidence-v1`) ist live und wird so auch auf der Quant-Seite gezeigt (Eigentümer 18.12.2026). Pro ETF: gewichteter Gesamtwert, Anteil mit Quant-Wert (`qc`) und mit Geschäftszahlen (`fc`), Bewertung (`mu`: KGV, EV/Umsatz, EV/EBITDA, KBV als gewichtete harmonische Mittel aus den Rendite-Kennzahlen des Value-Faktors, FCF-Rendite gewichtet). `nx` markiert ETFs, die nur außerbörslich (LS Exchange, Trade Republic) und nicht an Xetra gehandelt werden.
