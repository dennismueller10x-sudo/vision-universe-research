# Eingefrorene Europa-Veroeffentlichung vor der Pariser Symbolumstellung

Quelle: `discover/data/europe` @ d7a88759099a400142e17022b61b6577dc90790d
(„Europe Discover: Indexmitglieder aufgenommen (Lauf 50542357274)“, 19.12.2026, der letzte Stand vor
8739501c818 „Europa-Kursluecken: Fiscal.ai sample (Lauf 50546455032)“).
Eingefroren am 23.12.2026 fuer vier Tests unter `scripts/marketstack/tests/`:

- `europe-symbol-migration.test.mjs` und `europe-blue-chip-admission.test.mjs`: erwarten die 13 Pariser Titel
  (AC, AI, AIR, CDI, CS, DG, EL, ERF, MC, SOI, SU, TEP, VIE) noch mit dem alten Symbol `X.PA` und vorab
  ausgeschlossen (`manifest.refresh.preExcluded`), also als Umstellungskandidaten.
- `europe-xpar-identity-offline.test.mjs`: vergleicht die Anbieter-Metadaten von `X.XPAR` mit dem Katalogeintrag des
  alten Symbols `X.PA`.
- `europe-marketstack-diagnostics-once.test.mjs`: braucht die alten Pariser Symbole, die Kontrolle BN/OR/SAN.PA, alle
  Symbole des Probeplans #1285 und die E9-Luecken (2023-06-13, 2026-09-17) noch offen.

Warum: Lauf 50713021473 (a991bfed181, 21.12.2026) hat die 13 Titel auf `X.XPAR` umgestellt und aus `preExcluded`
genommen; seit Lauf 50546455032 sind die E9-Luecken von SAP.DE, SIE.DE, OR.PA, BNP.PA und TTE.PA gefuellt. Danach
stimmte der Live-Stand fuer keinen der vier Tests mehr.

Mitgenutzt seit 24.12.2026 von `core/tests/europe-discover-refresh.test.mjs`, Test „more than 5 % blocked securities …“
(Abbruchregel `Isolation.maxBlockedFor`): Er braucht einen Stand, bei dem zum Testdatum `runDate` (letzter Schluss plus
10 Tage) jeder der L+1 Konflikt-Titel mehr als 3 Sitzungen alt ist; nur dann sperrt das unveraenderte Frischetor die
gehaltenen Titel. Auf dem Live-Stand vom 23.12.2026 waren es an XETR, XCSE, XSTO und XSWX wegen der Feiertage nur
3 Sitzungen (Lauf 51445783669, „Missing expected rejection“). Der Test prueft diese Vorbedingung selbst.

Seit 25.12.2026 ist dieser Stand der Ausgangsstand aller Szenario-Tests der drei Refresh-Testdateien
`core/tests/europe-discover-refresh.test.mjs`, `europe-discover-schedule.test.mjs` und `europe-discover-known-invalid.test.mjs`.
Sie laufen im Abend-Refresh und im Close-Fill als Tor vor dem Commit und leiten ihr Laufdatum aus dem juengsten Schluss ab
(+10 Tage). Auf dem Live-Stand hing ihr Ergebnis deshalb am Kalendertag und an dem, was der Lauf gerade geschrieben hatte
(Laeufe 50737568037, 50906906246, 51010363857, 51445783669); ausserhalb von Feiertagswochen waeren zudem die vom Refresh
nicht angefragten Fiscal-Titel zum Laufdatum aelter als 7 Sitzungen und gesperrt gewesen. Mit diesem Stand ist das Laufdatum
fest (2026-12-28T18:00Z); `core/tests/europe-refresh-frozen-baseline.test.mjs` haelt Quell-Commit, Laufdatum und die
Vorbedingungen fest. Wird das Buendel aus einem anderen Commit neu gebaut, ist dieser Test anzupassen.

## Inhalt

`publication.json.br` (Brotli-JSON `{ meta, files }`; entpackt rund 87 MB): Manifest, Katalog, Kalender sowie
`series/` und `series-long/` von 449 Titeln:

- Pflichttitel (`REQUIRED` in `build.mjs`): die 13 Pariser Titel, BN/OR/SAN.PA, die E9-Stichprobe und jedes
  Katalog-Symbol des Probeplans `docs/reports/europe-marketstack-gap-analysis-20261103/europe_gap_route_probe_plan.json`,
- aufgefuellt mit den kleinsten Titeln der geprueften Basis bis zur Mindestgroesse des Universums (Basis 449,
  `core/europe-publication-isolation.js`; kleiner laesst `loadBaseline` nicht zu). Die 30 bis dahin zugelassenen
  Indexmitglieder fehlen, ebenso `fundamentals/`.

Reihen und Kalender sind byte-gleich zur Quelle. Katalog und Manifest sind auf diese Titel reduziert
(`securities`, `companies`, `series`, `history`, `logos`, `universe`, `publication`, `refresh.*`, `*.titles`) und neu
gebunden (sha256/bytes des Katalogs, Sperrliste ueber den Erzeuger `Isolation.build`). Zaehlerstaende bleiben
unveraendert. Abgeleitete, veroeffentlichte Daten des Repositories, keine Rohantworten des Anbieters.

## Neu erzeugen

    node scripts/marketstack/tests/fixtures/europe-before-paris-migration/build.mjs [--commit=<sha>] [--fast]

Liest nur aus git (kein Anbieter-Abruf; der Quell-Commit muss lokal vorliegen, z. B.
`git fetch --depth=1 origin <sha>`), dauert mit Brotli-Stufe 11 einige Minuten und schreibt `publication.json.br`.
`mount.mjs` entpackt das Buendel fuer einen Test in ein Temp-Verzeichnis (`<tmp>/discover/data/europe`):
`loadBaseline(ROOT, dir)` und `admitPublication({ baselineDir: dir })` lesen es wie die Veroeffentlichung,
`loadStored(root)` bzw. `runDiagnostics({ dataRoot: root })` ueber die Temp-Wurzel.
