# Eingefrorene Europa-Veroeffentlichung vor der Rueckverlaengerung

Quelle: `discover/data/europe` @ 55c78251faf807ec9dbaeb04236d9855998f954f
(Commit vor 66a4f9ff027 „Europa-Kursluecken: rueckverlaengerung (Lauf 51050364448)“, PR #3165).
Eingefroren am 22.12.2026 fuer `scripts/firecrawl/tests/europe-close-extend.test.mjs` und den
Monatsdeckel-Test in `scripts/firecrawl/tests/europe-close-fill-preflight.test.mjs`.

Warum: Die Tests erwarten Titel mit noch zu kurzer Historie (TIT.MI, LPK.DE, P4O.DE) und die
Zaehlerstaende des Manifests (`fill.creditsByMonth`, `fill.runs`, `fill.recordedFailedRuns`,
`fiscalSource.creditsByMonth`). Nach dem Rueckverlaengerungslauf stimmte der Live-Stand nicht mehr.

## Inhalt

`publication.json.br` (Brotli-JSON `{ meta, files }`, rund 5 MB; entpackt rund 90 MB): Manifest, Katalog,
Kalender sowie `series/` und `series-long/` von 452 Titeln:

- Pflichttitel `TIT.MI`, `LPK.DE`, `P4O.DE` (zu kurze Historie) und `SAP.DE` (Monatsdeckel-Test),
- aufgefuellt mit Titeln der geprueften Basis (zuerst die kleinsten freigegebenen ohne
  Rueckverlaengerungsbedarf) bis zur Mindestgroesse des Universums: Basis 449 plus die drei
  zugelassenen Pflichttitel (`core/europe-publication-isolation.js`, `universeOf`; kleiner laesst
  `loadBaseline` nicht zu). Daher fast die ganze Basis; die uebrigen 307 Titel fehlen.

Reihen und Kalender sind byte-gleich zur Quelle. Katalog und Manifest sind auf diese Titel reduziert
(`securities`, `companies`, `series`, `history`, `logos`, `universe`, `publication`, `refresh.*`,
`*.titles`) und neu gebunden (sha256/bytes des Katalogs, Sperrliste ueber den Erzeuger
`Isolation.build`). Zaehlerstaende bleiben unveraendert. Abgeleitete, veroeffentlichte Daten des
Repositories, keine Rohantworten.

## Neu erzeugen

    node scripts/firecrawl/tests/fixtures/europe-before-extension/build.mjs [--commit=<sha>]

Liest nur aus git (kein Anbieter-Abruf), dauert rund 5 Minuten (Brotli-Stufe 11; `--fast` fuer
Versuche) und schreibt `publication.json.br`. `mount.mjs` entpackt das
Buendel fuer einen Test in ein Temp-Verzeichnis (`<tmp>/discover/data/europe`), das
`loadBaseline(ROOT, dir)` wie die Veroeffentlichung liest.
