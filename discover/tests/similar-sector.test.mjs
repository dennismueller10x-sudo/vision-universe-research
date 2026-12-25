/* „Mehr wie …“ (Prüfung 25.12.2026): vor Pharmafirmen wie Novo Nordisk standen Banken und Ölwerte, weil nur der kuratierte Sektor
   zählte (rund 100 Titel) und „kein Sektor“ als gemeinsamer Sektor galt. Geprüft wird der ausgelieferte Stand. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const get = (t) => JSON.parse(readFileSync(new URL("../data/stocks/US_REAL/" + t + ".json", import.meta.url), "utf8"));

test("ähnliche Aktien kommen aus demselben Sektor; große kuratierte Werte stehen neben ihresgleichen", () => {
  for (const t of ["NVO", "MRNA", "AAPL", "JPM"]) {
    const d = get(t), cards = d.discoverNext.similar.cards;
    assert.equal(cards.length, 8, t); assert.ok(d.sectorLabel, t);
    for (const c of cards) assert.equal(get(c.symbol).sectorLabel, d.sectorLabel, t + " neben " + c.symbol);
  }
  const jpm = get("JPM");
  assert.ok(jpm.discoverNext.similar.cards.every((c) => get(c.symbol).sector === jpm.sector), "JPMorgan neben Großbanken");
});
