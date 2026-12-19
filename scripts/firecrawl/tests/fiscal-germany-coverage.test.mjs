import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fieldStats, barsOf, coverage, fundamentalSample } from "../fiscal-germany-coverage.mjs";

const Calendar = createRequire(import.meta.url)("../../../core/europe-exchange-calendar.js");

test("FG-1 · Feldstatistik zaehlt Felder ueber alle Balken, ohne Werte", () => {
  const s = fieldStats([{ date: "2026-12-17", closePrice: 1, highPrice: null }, { date: "2026-12-18", closePrice: 2, highPrice: 3 }]);
  assert.deepEqual(s, { bars: 2, counts: { date: 2, closePrice: 2, highPrice: 1 } });
  assert.deepEqual(fieldStats(null), { bars: 0, counts: {} });
});

test("FG-2 · Balken sortiert, ungueltige verworfen", () => {
  assert.deepEqual(barsOf([{ date: "2026-12-18T00:00:00Z", closePrice: 2 }, { date: "2026-12-17", close: 1 }, { date: "x", closePrice: 1 }, { date: "2026-12-16", closePrice: 0 }]),
    [["2026-12-17", 1], ["2026-12-18", 2]]);
});

test("FG-3 · Abdeckung: gefuellte und verbleibende Fehltage gegen den Regelkalender", () => {
  const end = "2026-12-18";
  const all = Calendar.sessions("XETR", "2016-01-01", end).map((s) => s.date);
  const holes = new Set(all.slice(-10, -7)); // drei Fehltage in den letzten 253
  const ms = new Set(all.filter((d) => !holes.has(d)));
  const r0 = coverage(ms, new Set(), end);
  assert.equal(r0.msMissing, 3); assert.equal(r0.gaps253Ms, 3); assert.equal(r0.supertraderMs, false); assert.equal(r0.technicalMs, false);
  const fi = new Set([...holes].slice(0, 2));
  const r1 = coverage(ms, fi, end);
  assert.equal(r1.filledByFiscal, 2); assert.equal(r1.missingInBoth, 1); assert.equal(r1.gaps253Comb, 1); assert.equal(r1.supertraderCombined, false);
  const r2 = coverage(ms, new Set(holes), end);
  assert.equal(r2.gaps253Comb, 0); assert.equal(r2.technicalCombined, true); assert.equal(r2.supertraderCombined, true);
  // marktweite Schliessung zaehlt nicht als Luecke
  const r3 = coverage(ms, new Set(), end, new Set(holes));
  assert.equal(r3.msMissing, 0); assert.equal(r3.supertraderMs, true);
  // zu kurze Historie: kein Supertrader
  const short = new Set(all.filter((d) => d >= "2022-01-01"));
  assert.equal(coverage(short, new Set(), end).supertraderMs, false);
  assert.equal(coverage(new Set(), new Set(), end), null);
});

test("FG-4 · Fundamental-Stichprobe: SDAX vor ohne Index, nie DAX", () => {
  const sec = (ticker, idx) => ({ ticker, listings: [{ mic: "XETR" }], indexes: idx.map((index) => ({ index })) });
  const cat = { securities: [sec("Z.DE", []), sec("A.DE", ["DAX"]), sec("B.DE", ["SDAX"]), sec("C.DE", ["MDAX"]), { ticker: "P.PA", listings: [{ mic: "XPAR" }], indexes: [] }] };
  assert.deepEqual(fundamentalSample(cat, 10), ["B.DE", "Z.DE"]);
  assert.deepEqual(fundamentalSample(cat, 1), ["B.DE"]);
});
