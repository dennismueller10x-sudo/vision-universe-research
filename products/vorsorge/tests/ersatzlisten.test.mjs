import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ersatzFuer, ersatzText, ausschnitt, nportListe, ladeNport } from "../producer/ersatzlisten.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const key = (n, i = "X") => { const e = ersatzFuer(i, n); return e && e.art + ":" + e.key; };

test("EL-1 nur eindeutige Paare", () => {
  assert.equal(key("Vanguard FTSE Japan UCITS ETF - (USD) Accumulating"), "teil:japan");
  assert.equal(key("Vanguard FTSE Developed Europe ex UK UCITS ETF"), "teil:europaExUk");
  assert.equal(key("Vanguard FTSE Developed Europe UCITS ETF"), "teil:europa");
  assert.equal(key("Vanguard USD Treasury Bond UCITS ETF (acc)"), "ucits:IE00BF2GFH28");
  assert.equal(key("Vanguard FTSE Global All-Cap UCITS ETF"), "us:VT");
  assert.equal(key("WisdomTree Cloud Computing UCITS ETF - USD Acc"), "us:WCLD");
  assert.equal(key("VANGUARD FUNDS PLC (USD) Distributing", "IE00B95PGT31"), "teil:japan");
  for (const n of ["Vanguard FTSE Developed Europe Small-Cap UCITS ETF", "Vanguard FTSE Global Small-Cap UCITS ETF", "WisdomTree Artificial Intelligence UCITS ETF", "WisdomTree Global Quality Dividend Growth UCITS ETF",
    "Fidelity US Quality Income UCITS ETF", "ARK Artificial Intelligence & Robotics UCITS ETF", "Vanguard ESG Global All Cap UCITS ETF", "iShares Core S&P 500 UCITS ETF", null]) assert.equal(key(n), null, n);
});

test("EL-2 Ausschnitt: nur die Laender der Region, auf 100 %", () => {
  const p = [...Array(30)].map((_, i) => ({ name: "J" + i, land: "Japan", gewicht: 0.2, klasse: "Aktien" }));
  const a = ausschnitt({ stand: "2026-12-30", positionen: [...p, { name: "US", land: "Vereinigte Staaten", gewicht: 60, klasse: "Aktien" }] }, "japan");
  assert.equal(a.positionen.length, 30);
  assert.ok(Math.abs(a.positionen.reduce((s, x) => s + x.gewicht, 0) - 100) < 1e-6);
  assert.equal(ausschnitt({ positionen: p.slice(0, 5) }, "japan"), null);
  assert.equal(ausschnitt(null, "japan"), null);
});

test("EL-3 SEC-Liste: Gesamtzahl, Stand und Hinweis", () => {
  const d = { rowFields: ["name", "weight", "country", "assetType", "isin", "vuTicker"], holdings: [["A", 0.6, "US", "EQUITY", "US1", "A"], ["B", -0.1, "JP", "EQUITY", "JP1", null], ["BlackRock Cash Funds: Institutional", 0.03, "US", "FUND", null, null]], positions: 250, asOf: "2026-06-30", seriesName: "TEST FUND", exposures: { countries: [{ key: "US", weight: 0.9 }, { key: "N/A", weight: 0.1 }] } };
  const l = nportListe(d);
  assert.equal(l.anzahl, 249); assert.equal(l.positionen.length, 1); assert.deepEqual(l.la, [["Vereinigte Staaten", 90], ["Ohne Angabe", 10]]);
  const t = ersatzText({ art: "us", key: "TST" }, l);
  assert.match(t, /TEST FUND \(TST\).*SEC, Stand 30\.06\.2026/);
  assert.equal(nportListe({ holdings: [] }), null);
});

test("EL-4 jeder genannte US-Fonds liegt in vorsorge/data/holdings", () => {
  const l = ladeNport(join(ROOT, "vorsorge/data/holdings"), (x) => x);
  for (const s of ["VT", "IWR", "VTC", "WCLD", "WCBR", "DGRW", "FFLC", "ARKK"]) assert.ok(l[s]?.positionen.length > 20, s);
});
