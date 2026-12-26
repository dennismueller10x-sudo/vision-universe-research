# Vorlage „KI-Beben, Teil 2: Die Firmen hinter dem KI-Boom"

Zweites Video zu einem Report: ein Vergleich aus echten Zahlen, danach Aktien-Check, Report, App. Ablauf: [docs/studio/REPORT_VIDEO.md](../../../../docs/studio/REPORT_VIDEO.md).

- **Bühne:** Säulen aus Ein-Dollar-Blöcken, maßstäblich. Werte, Namen und Logos stehen in `F` (`composition.html`), Lage in `X`, Reihenfolge in `FOK`.
- **Assets:** wie `ki-beben-report`, dazu `logo-<TICKER>.png` aus `discover/logos/files/` und `<TICKER>-lang.png`, `<TICKER>-kopf.png` aus `tools/app-bilder.mjs`.
- **App-Szene:** nur Kurs und Jahresverlauf. Weiter unten stehen Urteile („Sehr stark") und Jahreswerte; beides gehört nicht in ein Video mit genannten Firmen.

## Zahlen (Stand 24.12.2026)

| Firma | Kurs × Aktien / Umsatz der letzten vier Quartale | Wachstum letztes Quartal |
|---|---|---|
| Nvidia | 3.404 / 361,8 Mrd. $ = 9,4 | +103 % (115,8 Mrd. $, bis 25.10.2026) |
| Micron | 859,5 / 183,2 Mrd. $ = 4,7 | +366 % (63,61 gegen 13,64 Mrd. $, bis 3.12.2026) |
| Anthropic | 2.100 / 35,3 Mrd. $ = 59,5 | 12-mal (17,0 gegen 1,4 Mrd. $, bis 30.9.2026; Börsenprospekt) |
| Palantir | 501,5 / 7,29 Mrd. $ = 68,8 | +96 % (2,31 Mrd. $, bis 30.9.2026) |

Quelle der Bewertung: `discover/data/stocks/US_REAL/<TICKER>.json` (`fundamentals.valuation.ps`), Wachstum aus den Firmenmeldungen. Vor dem Posten neu prüfen, wenn mehr als ein paar Handelstage vergangen sind.
