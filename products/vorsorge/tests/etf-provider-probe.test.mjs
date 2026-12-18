import test from "node:test";
import assert from "node:assert/strict";
import { pickTargets, stats, redact } from "../../../scripts/vorsorge/etf-provider-probe.mjs";

test("PP-1: Auswahl nimmt alle fehlenden ISINs und eine Gegenprobe", () => {
  const stage1 = { historie: { jeIsin: {
    IE0000000001: { status: "providerError:x", gruppen: ["trade-republic"] },
    IE0000000002: { status: "OK", gruppen: ["scalable-capital"], from: "2010-01-04", to: "2026-12-17", rows: 10 },
    IE0000000003: { status: "OK", gruppen: ["trade-republic"] },
  } } };
  const t = pickTargets(stage1, 4);
  assert.equal(t.filter((x) => x.rolle === "fehlt-bei-marketstack").length, 1);
  assert.deepEqual(t.filter((x) => x.rolle === "gegenprobe-gefunden").map((x) => x.isin), ["IE0000000002", "IE0000000003"]);
});

test("PP-2: Kennzahlen ohne Kurse, Luecke in Tagen", () => {
  const s = stats([{ date: "2024-01-05", close: 2 }, { date: "2024-01-01", close: 1 }, { date: "x", close: NaN }]);
  assert.deepEqual(s, { rows: 2, from: "2024-01-01", to: "2024-01-05", maxGapDays: 4 });
});

test("PP-3: Schluessel werden aus Text entfernt", () => {
  const out = redact("https://x/y?apikey=SECRET123&a=1 access_key=abc", ["SECRET123"]);
  assert.ok(!out.includes("SECRET123") && !out.includes("abc"));
});
