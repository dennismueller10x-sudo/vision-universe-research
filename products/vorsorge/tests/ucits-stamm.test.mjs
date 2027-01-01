// Land und Branche je Wertpapier-ISIN aus den Listen anderer Anbieter (Owner 23.12.2026: keine Luecken).
import test from "node:test";
import assert from "node:assert/strict";
import { stammAusBestaenden, isinLand, positionsLand, istMischfonds } from "../producer/build-ucits.mjs";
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

test("Positionsland: auslaendische Aktien mit US-Ticker zaehlen nicht als USA (VanEck Semiconductor, 29.12.2026)", () => {
  const stamm = new Map([["US8740391003", { l: "Taiwan", s: null }], ["IE00B4BNMY34", { l: "Irland", s: null }]]);
  const L = (p, o) => positionsLand(p, { stamm, usTicker: true, ...o });
  assert.equal(L({ name: "Asml Holding Nv", isin: "USN070592100", land: "Netherlands" }), "Niederlande");
  assert.equal(L({ name: "Sk Hynix Inc", isin: "US78392B2060", land: "South Korea" }), "Südkorea");
  assert.equal(L({ name: "TAIWAN SEMICONDUCTOR-SP ADR", isin: "US8740391003", land: "United States" }), "Taiwan", "Mehrheit vor dem Boersenland eines Anbieters");
  assert.equal(L({ name: "ACCENTURE PLC-CL A", isin: "IE00B4BNMY34", land: null }), "Irland");
  assert.equal(L({ name: "MICROSOFT CORP", isin: "US5949181045", land: null }), "Vereinigte Staaten");
  assert.equal(L({ name: "Apple", isin: null, land: null }), "Vereinigte Staaten");
  assert.equal(L({ name: "YPF S.A.-SPONSORED ADR", isin: "US9842451000", land: null }), null, "Hinterlegungsschein ohne Angabe bleibt offen");
  assert.equal(L({ name: "Siemens", isin: "DE0007236101", land: null }, { usTicker: false }), "Deutschland");
});

test("Land einer Position: Fonds im Fonds zaehlt nicht nach seinem Sitz (Irland, Luxemburg)", () => {
  assert.equal(positionsLand({ name: "Xtrackers MSCI USA UCITS ETF 1C", isin: "IE00BJ0KDR00", klasse: "Aktien" }), null);
  assert.equal(positionsLand({ name: "ISHARES $ HY CORP BND ESG USD A", isin: "IE00BJK55B31" }, { etfs: new Set(["IE00BJK55B31"]) }), null, "gekuerzter Name, ISIN im ETF-Universum");
  assert.equal(istMischfonds(99.9, { Anleihen: 67.7, Aktien: 29.3 }), true);
  assert.equal(istMischfonds(99.9, { Anleihen: 97, Aktien: 3 }), false);
  assert.equal(istMischfonds(3, { Anleihen: 60, Aktien: 40 }), false, "keine Fonds im Fonds");
  assert.equal(positionsLand({ name: "CRH PLC", isin: "IE0001827041", klasse: "Aktien" }), "Irland");
});
