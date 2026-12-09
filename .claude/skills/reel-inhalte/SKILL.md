---
name: reel-inhalte
description: Recherchiert und schreibt die Inhaltsdateien für das Unternehmens-Reel der Aktienseite (aktie/reel-content/<T>.json: Hook, Satz, Sparten, Geldquellen, Stärken, Risiken, Fragen, Belege). Nutzen im geplanten Lauf oder wenn der Owner "Reel für <Aktie>" oder "weitere Reels" möchte.
---

# Reel-Inhalte

Jede Aktie mit Geschäftszahlen hat schon ein automatisches Reel (`aktie/reel.js`, Szenen aus der Discover-Aktiendatei). Dieser
Lauf vertieft es: je Aktie eine recherchierte Datei `aktie/reel-content/<T>.json` (Schema `vu-reel-content-1`). Vorlage für
Aufbau, Ton und Länge: `aktie/reel-content/AMZN.json`. Regeln: `docs/publishing/HANDBUCH.md` Abschnitt 12, `docs/legal/WORTWAHL.md`.

## Ablauf

1. **Zweig.** Auf dem neuesten `main` arbeiten (`git fetch origin main`, Arbeitszweig neu von `origin/main`).
2. **Aktien wählen.** `node products/aktie/producer/reel-queue.mjs --plan --n <Anzahl>` (geplanter Lauf: 150) nennt den
   Wochenplan, größter Börsenwert zuerst (Owner 07.12.2026), Aktualisierung und neue Aktien gemischt:
   „aktualisieren“ mit Grund „neues Geschäftsjahr“ (Aktiendatei hat ein jüngeres Jahr als die Datei), „neuer Bericht“
   (seit dem `datenstand` der Datei hat die Firma einen 10-Q oder 10-K eingereicht, älter als 21 Tage), „ohne Datenstand“
   oder „älter als 4 Monate“ → Datei auf den neuesten Stand bringen; „neu“ → Datei anlegen. Dazu die Aufräumliste „ohne Aktie“ (nicht mehr
   im Universum) → bei neuem Kürzel unter dem neuen Kürzel neu anlegen, sonst die Datei entfernen. Aktien ohne eigenes Geschäft
   (SPAC, Fonds, Trust, börsennotierte Anleihe, delistet) bekommen keine Datei, sondern einen Eintrag mit Grund in
   `products/aktie/producer/reel-ausgelassen.json`; die Warteschlange überspringt sie dann. Nennt der Auftrag Aktien, gelten die.
3. **Recherchieren, je Aktie.** Zuerst die Quellen des Unternehmens: Jahresbericht (Form 10-K), Ergebnis-Mitteilung zum
   Geschäftsjahr, Investor-Relations-Seite; danach große Medien. Mindestens zwei Belege mit Adresse.
   - **Identität zuerst (Audit 08.12.2026):** Ticker, Firmenname und CIK der Aktiendatei müssen zum Emittenten der Belege
     passen. Nach Übernahme, Umbenennung oder Tickerwechsel (SUPN: seit 03.11.2026 Indivior unter neuem Namen, nicht mehr
     Supernus Pharmaceuticals) beschreibt eine alte Datei die falsche Firma: dann neu schreiben oder entfernen. Steht der
     Ticker in `quant/data/universe/cik-map.json` unter `successionGuard.pending`, erst klären.
   - **Zahlen** (Sparten-Umsatz, Sparten-Gewinn, Umsatzanteile) nur aus Bericht oder Mitteilung des Unternehmens, für das jüngste
     abgeschlossene Geschäftsjahr. Die Summe der Sparten muss zum Konzernumsatz der Aktiendatei passen
     (`discover/data/stocks/US_REAL/<T>.json`, `fundamentals.latest.annual.revenue`); weicht sie um mehr als 2 % ab, die Sparten weglassen.
     Nennt das Unternehmen keinen Sparten-Gewinn, `gewinn` bei allen Sparten weglassen. Nichts schätzen.
   - **Stärken und Risiken:** je drei, belegbar, beschreibend. Risiken stehen im Abschnitt „Risk Factors“ des Jahresberichts.
   - **Aktualität (Owner 09.12.2026: höchstens ein paar Wochen Verzug).** Außer dem Jahresbericht immer den jüngsten
     Quartalsbericht (10-Q: Lagebericht und neue Risiken) und alle 8-K seit dem Jahresbericht lesen
     (`https://data.sec.gov/submissions/CIK##########.json`, Liste `filings.recent`). Was seitdem geschah, gehört in den
     Text: Übernahmen und Verkäufe (abgeschlossen oder nicht), Umbenennung, Zukäufe, Werksschließungen, Chefwechsel,
     Kapitalerhöhungen, Börsen-Mindestkursverfahren, Fälligkeiten von Anleihen, Insolvenzantrag. Zeitform prüfen: nichts im
     Präsens, das abgeschlossen ist. Ein Risiko, das sich erledigt hat, ersetzen. Sparten und Geldquellen bleiben beim
     jüngsten Geschäftsjahr; laufende Zahlen aus dem 10-Q dürfen in Stärken/Risiken stehen, mit Zeitraum.
   - **`datenstand`** (Pflicht): Periodenende des jüngsten berücksichtigten 10-Q oder 10-K (JJJJ-MM-TT), z. B. `2026-09-30`.
     Die Warteschlange vergleicht ihn mit den SEC-Meldungen; nur eintragen, was wirklich gelesen wurde.
4. **Schreiben.** Felder wie in der Vorlage. Der Hook ist ein Satz, der überrascht und stimmt (höchstens 90 Zeichen, ein Wort
   darf mit `*Sternen*` hervorgehoben sein). Die Schätzfrage fragt nach einer Zahl von 0 bis 100, die überrascht. Icons nur aus
   `VUReel.ICONS`. Ton: einfach, konkret, kein Hype. Keine Empfehlung, kein Kursziel, keine Aussage über den künftigen Kurs.
5. **Prüfen.** `node products/aktie/producer/build-reel-index.mjs` (prüft jede Datei, schreibt das Verzeichnis), dann
   `node --test products/aktie/tests/reel.test.mjs`. Jede Zahl der Datei noch einmal gegen ihren Beleg lesen.
   Wer AMZN oder TSLA ändert (oder `aktie/reel.js`/`reel.css`): `node landing/scripts/reels.mjs`, denn die Website
   www.visionuniverse.de zeigt diese beiden Reels mit demselben Player (`landing/web/reel/`, Test `core/tests/www-reels.test.mjs`).
6. **Veröffentlichen.** Ein Commit, ein PR „Reel-Inhalte: <Ticker …>“, Label `merge-bereit`.

Nicht nehmen: Zahlen, die nur ein Dritter nennt; Vorwürfe gegen Personen; alles, was sich nicht belegen lässt. Lieber eine
Szene weniger (Feld weglassen) als eine unbelegte Zahl.
