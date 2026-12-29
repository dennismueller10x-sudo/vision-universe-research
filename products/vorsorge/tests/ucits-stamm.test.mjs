// Land und Branche je Wertpapier-ISIN aus den Listen anderer Anbieter (Owner 23.12.2026: keine Luecken).
import test from "node:test";
import assert from "node:assert/strict";
import { stammAusBestaenden, isinLand } from "../producer/build-ucits.mjs";
import { land } from "../producer/lib/ucits-norm.mjs";

test("Stamm: Mehrheitswert je ISIN, normiert", () => {
  const best = {
    A: { positionen: [{ isin: "TW0002330008", land: "Taiwan", sektor: "Information Technology" }] },
    B: { positionen: [{ isin: "TW0002330008", land: "Republik China (Taiwan)", sektor: "Halbleiter" }, { isin: "KR7005930003", land: "South Korea", sektor: null }] },
    C: { positionen: [{ isin: "TW0002330008", land: null, sektor: null }, { name: "ohne ISIN", land: "Japan" }] },
  };
  const m = stammAusBestaenden(best);
  assert.deepEqual(m.get("TW0002330008"), { l: "Taiwan", s: "Technologie" });
  assert.deepEqual(m.get("KR7005930003"), { l: "Südkorea", s: null });
  assert.equal(m.size, 2);
});

test("ISIN-Land nur fuer Aktien und nicht fuer Sitzlaender", () => {
  assert.equal(isinLand("JP3633400001", null), "Japan");
  assert.equal(isinLand("KYG017191142", null), null);
  assert.equal(isinLand("XS1234567890", null), null);
  assert.equal(isinLand("DE0001102580", "Fixed Income"), null);
  assert.equal(isinLand("DE0007164600", "Equity"), "Deutschland");
});

test("Laenderschreibweisen der Anbieter", () => {
  for (const [a, b] of [["Großbritannien (UK)", "Vereinigtes Königreich"], ["Turkey", "Türkei"], ["UAE", "Vereinigte Arabische Emirate"], ["Macao", "Macau"], ["Korea, Republik (Südkorea)", "Südkorea"], ["Russian Federation", "Russland"], ["--", null]]) assert.equal(land(a), b, a);
});
