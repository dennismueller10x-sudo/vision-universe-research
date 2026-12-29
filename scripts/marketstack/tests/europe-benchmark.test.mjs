/** DAX-Vergleichsindex (ETF-Proxy EXS1): Lieferpruefung, Anhaengen ohne Umschreiben, Vergleich auf der Aktienseite. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { verifyServed, appendCloses, BENCHMARK, run } from "../europe-benchmark.mjs";
const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js");
const Detail = require("../../../discover/engines/europe-detail.js");

const sessions = Calendar.sessions("XETR", "2025-12-01", "2026-12-18").map((x) => x.date);
const rows = sessions.map((date, i) => ({ providerTicker: "EXS1.DE", providerExchange: "XETR", currency: null, date, close: 180 + i * 0.1 }));

test("geliefert nur mit Symbol, Handelsplatz, Waehrung, 250 Schluessen auf Xetra-Sitzungen und frischem letzten Tag", () => {
  const pts = rows.map((r) => [r.date, r.close]);
  assert.deepEqual(verifyServed(rows, pts, "2026-12-20T12:00:00Z"), { served: true, reasons: [] });
  assert.ok(verifyServed(rows.map((r) => ({ ...r, providerTicker: "DAX" })), pts, "2026-12-20T12:00:00Z").reasons.includes("SYMBOL_MISMATCH"));
  assert.ok(verifyServed(rows, pts.slice(0, 100), "2026-12-20T12:00:00Z").reasons.includes("TOO_FEW_CLOSES"));
  assert.ok(verifyServed(rows, pts, "2027-01-20T12:00:00Z").reasons.includes("STALE"));
  assert.ok(verifyServed(rows, [...pts, ["2026-12-19", 1]], "2026-12-20T12:00:00Z").reasons.includes("NON_SESSION_CLOSE"));
  assert.equal(BENCHMARK.proxy.providerSymbol, "EXS1.DE");
});

test("Anhaengen: nur neuere Tage, gleicher Tag mit anderem Schluss haelt an", () => {
  const prev = [["2026-12-16", 10], ["2026-12-17", 11]];
  assert.deepEqual(appendCloses(prev, [{ date: "2026-12-17", close: 11 }, { date: "2026-12-18", close: 12 }]).points.at(-1), ["2026-12-18", 12]);
  assert.equal(appendCloses(prev, [{ date: "2026-12-17", close: 11.5 }]).conflict, "2026-12-17");
});

test("Probelauf ohne Schluessel fragt nichts an; ohne Schluessel kein echter Lauf", async () => {
  const out = mkdtempSync(join(tmpdir(), "vu-bench-")); writeFileSync(join(out, "manifest.json"), "{}\n");
  const r = await run({ out, dryRun: true, now: "2026-12-20T12:00:00Z" });
  assert.equal(r.requests, 0); assert.equal(r.written, false);
  await assert.rejects(run({ out, now: "2026-12-20T12:00:00Z" }), /MARKETSTACK_API_KEY/);
});

test("Aktienseite: relative Staerke als Differenz der Log-Renditen, Beta aus Tagesrenditen", () => {
  const bench = rows.map((r, i) => [r.date, 100 * Math.exp(0.001 * i + 0.01 * Math.sin(i))]);
  const stock = bench.map(([d, v], i) => [d, 50 * Math.pow(v / 100, 1.5) * Math.exp(0.0005 * i)]);
  const c = Detail.benchmarkComparison(stock, bench);
  assert.equal(c.status.relativeStrength12M, "CALCULATED");
  assert.ok(Math.abs(c.metrics.beta1Y - 1.5) < 0.01, String(c.metrics.beta1Y));
  const last = stock.length - 1, i0 = stock.findIndex((p) => p[0] >= Detail.monthsBack(stock[last][0], 1));
  assert.ok(Math.abs(c.metrics.relativeStrength1M - (Math.log(stock[last][1] / stock[i0][1]) - Math.log(bench[last][1] / bench[i0][1]))) < 1e-5);
  const e = Detail.enrich({ securityId: "x", metrics: {} }, { points: stock, benchmark: bench });
  assert.equal(e.benchmark.id, "DAX"); assert.ok(typeof e.metrics.relativeStrength12M === "number");
  assert.equal(Detail.enrich({ securityId: "x", metrics: {} }, { points: stock }).benchmark, undefined);
});

test("Workflow: Proxy-Lauf im Tagesrefresh, Schluessel nur aus dem Secret, kein Fehlschlag des Refresh", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/europe-discover-refresh.yml", import.meta.url), "utf8");
  const i = wf.indexOf("node scripts/marketstack/europe-benchmark.mjs --out discover/data/europe");
  assert.ok(i > 0);
  const step = wf.slice(wf.lastIndexOf("- name:", i), i);
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /MARKETSTACK_API_KEY: \$\{\{ secrets\.MARKETSTACK_API_KEY \}\}/);
});

test("echter Lauf (ohne Test-Transport) bucht über die gemeinsame Credit-Abrechnung statt budgetUnverified", async () => {
  const out = mkdtempSync(join(tmpdir(), "vu-bench-live-")); writeFileSync(join(out, "manifest.json"), "{}\n");
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; const data = rows.slice().reverse().map((r) => ({ symbol: "EXS1.DE", exchange: "XETR", date: r.date + "T00:00:00+0000", open: r.close, high: r.close, low: r.close, close: r.close, volume: 1 }));
    const body = JSON.stringify({ pagination: { limit: 1000, offset: 0, count: data.length, total: data.length }, data });
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body, json: async () => JSON.parse(body) }; };
  try {
    const r = await run({ out, apiKey: "synthetic", now: "2026-12-20T12:00:00Z" });
    assert.ok(calls >= 1, "Anfrage wurde gesendet");
    assert.ok(!r.reasons.some((x) => /budgetUnverified/.test(x)), r.reasons.join(","));
  } finally { globalThis.fetch = original; }
});
