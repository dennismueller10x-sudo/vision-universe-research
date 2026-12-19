import test from "node:test";
import assert from "node:assert/strict";
import { companyKey, density, buildSample, extractBars, compareSeries, summarizeFinancials, FIXED } from "../fiscal-sample-test.mjs";

test("FC-1 · Fiscal-Key aus Ticker und MIC", () => {
  assert.equal(companyKey("SAP.DE", "XETR"), "XETR_SAP");
  assert.equal(companyKey("123F.DE", "XETR"), "XETR_123F");
  assert.throws(() => companyKey("X", "XE"));
});

test("FC-2 · Dichte misst Luecken in der eigenen Spanne", () => {
  assert.equal(density([["2026-12-14", 1], ["2026-12-15", 1], ["2026-12-16", 1], ["2026-12-17", 1], ["2026-12-18", 1]]), 1);
  assert.equal(density([["2026-12-14", 1], ["2026-12-18", 1]]), 0.4);
});

test("FC-3 · Stichprobe: luecken-reichste je Markt plus feste Faelle, ohne Doppel", () => {
  const pts = (n, step) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2020, 0, 1) + i * step * 864e5).toISOString().slice(0, 10), 1]);
  const ms = new Map([
    ["A.DE", { ticker: "A.DE", mic: "XETR", points: pts(300, 1) }],
    ["B.DE", { ticker: "B.DE", mic: "XETR", points: pts(300, 3) }],
    ["C.PA", { ticker: "C.PA", mic: "XPAR", points: pts(300, 2) }],
    ["D.PA", { ticker: "D.PA", mic: "XPAR", points: pts(300, 1) }],
  ]);
  const s = buildSample(ms, { xetr: 1 });
  assert.equal(s[0].ticker, "B.DE"); assert.equal(s[1].ticker, "C.PA");
  assert.equal(s.length, 2 + FIXED.length);
  assert.equal(new Set(s.map((x) => x.ticker)).size, s.length);
});

test("FC-4 · Balken erkennen ohne Werte zu melden", () => {
  const x = extractBars({ prices: [{ date: "2026-12-18", close: 2 }, { date: "2026-12-17", close: 1 }] });
  assert.deepEqual(x.bars, [["2026-12-17", 1], ["2026-12-18", 2]]);
  assert.deepEqual(x.fields, ["close", "date"]);
  assert.deepEqual(extractBars({ prices: [{ foo: 1 }] }).bars, []);
});

test("FC-5 · Vergleich: gefuellte Luecken, Uebereinstimmung, Split als Bruch", () => {
  const ms = [["2026-01-05", 10], ["2026-01-07", 10], ["2026-01-08", 30]];
  const fi = [["2025-01-02", 3], ["2026-01-05", 10 / 3], ["2026-01-06", 10 / 3], ["2026-01-07", 10 / 3], ["2026-01-08", 10]];
  const c = compareSeries(fi, ms);
  assert.equal(c.gapDaysFilledByFiscal, 1);
  assert.equal(c.overlapDays, 3);
  assert.equal(c.ratioBreaks, 0);
  assert.ok(c.extraHistoryYears > 0.9);
  const brk = compareSeries([["2026-01-05", 10], ["2026-01-07", 5]], [["2026-01-05", 10], ["2026-01-07", 10]]);
  assert.equal(brk.ratioBreaks, 1);
});

test("FC-6 · Fundamentaldaten nur als Struktur", () => {
  const f = summarizeFinancials({ reportingTemplate: "standard", metrics: [{ name: "Revenue" }, { name: "Net Income" }],
    data: [{ periodType: "annual", fiscalYear: 2024, revenue: 5 }, { periodType: "quarterly", fiscalYear: 2025 }] });
  assert.deepEqual(f.periods, { annual: 1, quarterly: 1, other: 0 });
  assert.equal(f.firstYear, 2024); assert.equal(f.concepts.revenue, true); assert.equal(f.concepts.totalAssets, false);
  assert.ok(!JSON.stringify(f).includes('"revenue":5'));
});
