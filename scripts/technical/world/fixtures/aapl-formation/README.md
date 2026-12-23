# Eingefrorene AAPL-Vorlage für die Browser-Prüfung „Formationsfokus“

Quelle: `quant/data/product/technical-signals-v1/AA.json.gz` @ 98a168820ee28ee5e5beea62ac98b4bcfc58fefc
(Lauf „Materialize Technical …“ vom 22.12.2026, `generatedAt` 2026-12-22T07:00:31Z, letzter Bar 21.12.2026).
Eingefroren am 23.12.2026 für die Prüfung „Formationsfokus“ in `scripts/technical/world/browser-qa.mjs`.

Warum: Die Prüfung öffnet `#/chart/AAPL/signale` und braucht eine Befundkarte mit Formation (Regeln,
Zeile „Historisch“ aus `technical/data/formation-evidence.json`, Fokus-Link ins Chart Studio). Die Formationen
rechnet die App im Browser aus den Bars des Instruments. Ab dem Lauf vom 23.12.2026 (Bar 22.12.) erkennt die
Engine bei AAPL keine Formation mehr; die Prüfung wurde rot, obwohl App und Engine unverändert waren, und
blockierte PRs, die Technical nicht berühren. Ob eine Aktie heute eine Formation hat, entscheidet der Markt,
nicht der Code.

## Inhalt

`instrument.json.gz`: das Shard-Dokument mit nur dem Instrument `AAPL`, byte-gleich übernommen (Bars, Bundle,
Historie, Herkunft) samt `schemaVersion`, `shard`, `generatedAt` der Quelle und einem Feld `fixture`
(Quelle, Commit, Ticker). Im Stand erkennt die Engine eine Formation (`SUPPORT_TRENDLINE`, Zustand
`INVALIDATED`); „Alle Befunde“ zeigt sie als Befundkarte mit Regeln. Abgeleitete, veröffentlichte Daten des
Repositories, keine Rohantworten.

`mount.mjs`: leitet in einer Playwright-Seite die beiden Adressen, unter denen die App das Instrument sucht
(`technical/engine/model.js#technicalPaths`: `by-ticker/AAPL.json.gz` und `AA.json.gz`), auf die Vorlage um.
Code, Engines, Evidenz und Kopfkurs kommen weiter aus dem Repository. Die Umleitung gilt nur in der Prüfung
„Formationsfokus“; davor und danach lädt die Seite ein leeres Dokument, damit der Instrument-Cache der App
weder Live-Stand in die Prüfung noch die Vorlage in spätere Prüfungen trägt.

Die Prüfung bleibt so streng wie vorher und stellt zusätzlich fest, dass die Vorlage eine Formation zeigt
(sonst „Vorlage zeigt keine Formation“): Evidenzzeile, Fokus-Link, Erkennungsmarke und überschneidungsfreie
Beschriftungen werden weiter geprüft. Ändert sich die Formations-Engine so, dass der Stand keine Formation mehr
ergibt, meldet die Prüfung das; dann eine neue Quelle wählen und neu bauen.

## Neu erzeugen

    node scripts/technical/world/fixtures/aapl-formation/build.mjs [--commit=<sha>] [--ticker=AAPL]

Liest nur aus git (`git show`, im flachen Checkout wird der Commit nachgeladen), kein Anbieter-Abruf, keine
Rechnung. Schreibt `instrument.json.gz` neu; bei gleichem Commit ist das Ergebnis byte-gleich.
