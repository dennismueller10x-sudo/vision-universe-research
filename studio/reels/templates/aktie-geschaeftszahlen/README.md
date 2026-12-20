# Vorlage „Aktie: Geschäftszahlen“ (datengesteuert, US und Europa)

Ein Reel zu einer einzelnen Aktie aus den Daten des Produkts, auch für deutsche und europäische Aktien (Owner 19.12.2026: „Auch Logos, Reels etc.“). Sechs Szenen: Aussage aus den Zahlen (Hook), Umsatz vor zehn Jahren und heute, drei Kennzahlen, Schlusskurs und KGV, Einordnung („Zahlen der Vergangenheit. Kein Ausblick.“), App.

Daten, Sprechtext, Caption und Storyboard erzeugt `studio/reels/tools/stock_storyboard.mjs` (keine Netzanfrage, kein HeyGen-Aufruf, schreibt nur nach `--out`):

```bash
node studio/reels/tools/stock_storyboard.mjs --security=ref_SAP_DE_XETR --out=/tmp/reel-sap
cd /tmp/reel-sap && python3 -I <repo>/studio/reels/tools/build_script.py script.txt timing words-estimate.json timing.json
# Vorschau ohne Stimme: composition.html, render.mjs und assets/ in den Ordner, dann
node render.mjs out=preview timing=timing.json data=data.json ovl=0 times=2,13,25,34,42,47
```

- **Quellen:** Europa `discover/data/europe/fundamentals/<securityId>.json` (Fiscal.ai über Firecrawl, Form der US-Aktiendatei), Name, Kürzel und Index aus `discover/data/europe/catalog.json`, Kurs = Tagesschluss der Hauptnotierung (Marketstack, unbereinigt). US: `--doc=<Aktiendatei>` in derselben Form.
- **Alle Europa-Titel:** `--alle-europa --out=<Ordner>` baut das Storyboard für jeden Titel mit Geschäftszahlen (je Titel ein Ordner, Übersicht `europa.json`); die Reihenfolge nach Börsenwert zeigt `node products/aktie/producer/reel-queue.mjs --europa`.
- **Europa in Euro (Owner 20.12.2026):** Nicht-Euro-Titel (CHF, GBX, DKK, SEK, NOK …) rechnet das Werkzeug über den zentralen FX-Layer in Euro um (EZB-Referenzkurs des jeweiligen Tages: Kurs am Kurstag, Umsatz zum Geschäftsjahresende, Gewinn zum Ende des Zeitraums). Fehlt ein Tageskurs, entsteht kein Reel (`NICHT_IN_EURO`) statt eines halb umgerechneten. Ein Verlust heißt im Reel „Verlust“ (Betrag ohne Minus, ohne Nettomarge).
- **Währung:** Beträge in der Berichts- bzw. Börsenwährung, deutsche Schreibweise (`36,8 Mrd. €`, `187,20 €`), gesprochen ausgeschrieben („sechsunddreißig Komma acht Milliarden Euro“, „hundertsiebenundachtzig Euro zwanzig“), Jahre und Datum ebenfalls ausgeschrieben.
- **Wortwahl** ([WORTWAHL.md](../../../../docs/legal/WORTWAHL.md)): beschreibend, kein Kursziel, kein Ausblick, keine Empfehlung. Das Werkzeug prüft Sprechtext und Caption gegen die verbotenen Wörter (`storyboard.json`, Feld `wortwahl`) und meldet Treffer.
- **Fehlen Daten** (Umsatzvergleich, Gewinn der letzten zwölf Monate, Schlusskurs), bricht es mit `DATEN_FEHLEN` ab statt Platzhalter zu zeigen.
- **Echte Produktion** wie `studio/reels/README.md`: Stimme (ein HeyGen-Aufruf, etwa 0,10 bis 0,15 USD, nur nach Freigabe), `tighten.py`, `build_script.py … timing words.json timing.json`, Rendern, Ton, `compose.sh`. Veröffentlicht wird nur im Approval Center durch den Owner.
