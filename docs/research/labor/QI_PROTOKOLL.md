# Studie Q+I: Qualität + Insider-Käufe auf dem Holdout 2008–2015

Registriert am 30.11.2026, vor dem ersten Lauf. Forschung, nicht zertifiziert. Ergebniszahlen nur versiegelt an den Owner.

## 1. Anlass

- Das Strategie-Labor (`PROTOKOLL.md`, Lauf 42023060404) hat keine der 78 Varianten zugelassen.
- `BERICHT.md` nennt eine Hypothese für eine eigene Studie: Qualität kombiniert mit Insider-Käufen lag in der Suche
  2016–2023 roh über SPY, aber nicht in beiden Hälften.
- Prüfbar ist sie nur auf unberührten Daten. Unberührt ist allein der Holdout 2008–2015, den das Labor nie gerechnet hat.

## 2. Hypothese und Varianten (vollständig, keine weiteren)

- **Signal K6 wie im Labor (§6):** Mittel aus zwei Perzentilen.
  - Qualität: Mittel der Familien quality und profitability.
  - Insiderkauf-Merkmal: mindestens ein Officer oder Director mit Form-4-Kauf (Code P) in den letzten 26 Wochen, eingereicht vor dem Stichtag.
- **Vier Varianten, alle mit 25 Titeln:** Umschichtung alle 13 oder 26 Wochen, jeweils mit und ohne SPY-Marktfilter
  (SPY > SMA200, sonst Cash): `K6-F0-W13-N25`, `K6-F0-W26-N25`, `K6-F1-W13-N25`, `K6-F1-W26-N25`.
- Depotbau, Liquidität, Kosten (10 + 10 bp plus halber Spread), Cash-Verzinsung, Endwerte delisteter Titel, Daten und
  Sichtbarkeit unverändert nach `PROTOKOLL.md` §§ 4–5. Der Code dazu ist `run-labor.cjs`, Phase `qi`.

## 3. Fenster (festgelegt nach dem Rauchtest, ohne Blick auf Renditen; Freigabe Bedingung 1)

- Rauchtest 46353741989 (`runs/qi-smoke-public.json`): Anteil der Titel mit Qualitätsdaten im Mittel je Jahr.

  | Jahr | 2008 | 2009 | 2010 | 2011 | 2012 | 2013 | 2014 | 2015 |
  |---|---|---|---|---|---|---|---|---|
  | Anteil | 0 % | 0 % | 11 % | 29 % | 62 % | 68 % | 69 % | 69 % |

  Insiderdaten sind durchgehend vorhanden: 77 Quartale, rund 800 Titel mit Kauf in 26 Wochen.
- **Regel:** Das Fenster beginnt im ersten Kalenderjahr, in dem mindestens 50 % der Titel Qualitätsdaten haben.
  **Fenster: `2012-01-01` bis `2015-12-31`.** Die Jahre 2008 bis 2011 werden nicht gerechnet.
- Vier Jahre sind wenig; das senkt die Teststärke weiter und wird im Urteil genannt.
- Genau ein Lauf. Danach liegt `runs/qi-public.json` im Repository, und die Phase verweigert jeden weiteren Lauf.

## 4. Urteil je Variante

- **besteht, gesichert:** alles gilt.
  - Gesamtrendite netto über SPY-Gesamtrendite im Holdout.
  - Gepaarter zirkulärer Block-Bootstrap der wöchentlichen Log-Überrendite (13 Wochen, 9.999 Wiederholungen,
    Saat 20261106), Holm über die vier Varianten: p ≤ 0,05.
  - Vorsprung zu SPY bleibt bei allen drei Empfindlichkeiten bestehen: Cash unverzinst, Engine-Kosten 1 + 5 bp,
    strenge Endwerte (UNKNOWN 30 %).
- **besteht, nicht gesichert:** Gesamtrendite über SPY, aber eine der übrigen Bedingungen fehlt.
- **besteht nicht:** Gesamtrendite nicht über SPY.
- **nicht bestimmbar:** Daten fehlen (zum Beispiel Insiderquartale), nie automatisch „besteht nicht“.
- Folge:
  - „besteht, gesichert“ startet einen Papiertrack mit eingefrorenen Regeln (`PROTOKOLL.md` §10).
  - „besteht, nicht gesichert“ wird als Hinweis notiert und ist kein Beleg.

## 5. Grenzen (vorab benannt)

- **XBRL-Lücke:** SEC companyfacts liefert XBRL erst ab 2009, für kleinere Emittenten ab Mitte 2011. In den ersten
  Holdout-Jahren fehlt Qualität für viele Titel. Welche Titel einen Score haben, zeigt der Rauchtest (`runs/qi-smoke-public.json`).
- **Teilweise gesehen:** Gross Profitability, als Teil von „Fassung B“, wurde in Backtest 2.0 (§4r, Kontrolle
  `combo_mom_gpa`) über 2010–2015 gemessen. Die Kombination mit Insider-Käufen und dieses Fenster in der Labor-Mechanik
  sind unberührt.
- **Teststärke:** Acht Jahre bei vier Varianten sind wenig. Ein „besteht nicht“ belegt keine Gleichheit.

## 6. Freigabe

Der Lauf startet erst, wenn zwei Dinge vorliegen:
- `docs/research/labor/QI_FREIGABE.md` mit „Bestätigung der Steuerung“;
- der sha256 dieser Datei, gesetzt in `QI_PROTOCOL_SHA256` in `run-labor.cjs`.
