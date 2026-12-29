# Netz „Wer hängt an wem?“ (Karte auf der Aktienseite, `aktie/netz/`)
Belegte Geschäftsbeziehungen (Kunde, Lieferant, Beteiligung) mit wörtlichem Zitat, Datum und Link.
- `belege/<TICKER>.json`: Suche je großer Firma. `geprueft`: `quelle` (Zitat im Originaltext gefunden), `bericht …` (im gespeicherten Jahresbericht), `zweitlesung` (unabhängig nachgelesen), `null` (offen, wird nicht gezeigt). `sicher: false` wird nicht gezeigt.
- `belege/berichte.json`: Nennungen aus den Jahresberichten von 1.000 Firmen.
- `AUFTRAG-*.md`: Such- und Belegregeln. `werkzeug/`: Prüfung und Entwurfsbau (Pfade zeigen auf den Arbeitsordner der Sitzung).
- `belege/daten.json.gz`: alle geprüften Verbindungen (Eingabe für `products/aktie/producer/build-netz.mjs`, vorher entpacken); `belege/universum.json.gz`: Kürzel des Universums. Neue Berichte: `werkzeug/erweitern.py` (Pakete, Sinnprüfung nach `SINN-REST.md`, Übernahme).
