// Weiterfuehrung einer Multi-Asset-Reihe bei Abrufausfall (scripts/market/lib/multi-asset-carry-forward.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { carryForward, isTransportFailure } from "../../scripts/market/lib/multi-asset-carry-forward.mjs";

const NOW = new Date("2026-12-19T02:40:00Z");
const prev = {
  symbol: "N225", fetchedAt: "2026-12-18T21:22:17.827Z", frequency: "DAILY", representation: "OBSERVATIONS",
  licenseClass: "CITATION_REQUIRED", seriesTitle: "NIKKEI225", crossCheck: { ok: true },
  points: [["2026-12-17", 60000.1], ["2026-12-18", 60482.35]]
};

test("CF-1: HTTP 403 fuehrt die veroeffentlichte Reihe mit altem Stand weiter", () => {
  const r = carryForward({ symbol: "N225", error: new Error("HTTP 403"), previous: prev, now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.series.fetchedAt, prev.fetchedAt, "alte Abrufzeit bleibt");
  assert.deepEqual(r.series.points, prev.points);
  assert.equal(r.series.licenseClass, "CITATION_REQUIRED");
  assert.equal(r.carriedForward.lastObservation, "2026-12-18");
  assert.equal(r.carriedForward.reason, "HTTP 403");
});

test("CF-2: inhaltliche Befunde fuehren nicht weiter", () => {
  for (const m of ["FRED-Lizenzklasse PRE_APPROVAL_REQUIRED statt CITATION_REQUIRED", "keine FRED-Reihe fuer N225", "kein TIINGO_API_KEY"]) {
    assert.equal(isTransportFailure(m), false, m);
    assert.equal(carryForward({ symbol: "N225", error: new Error(m), previous: prev, now: NOW }).ok, false, m);
  }
  for (const m of ["HTTP 503", "fetch failed", "This operation was aborted", "connect ETIMEDOUT 1.2.3.4:443"]) assert.equal(isTransportFailure(m), true, m);
});

test("CF-3: keine Weiterfuehrung ohne Reihe, bei fremdem Symbol, Stufenreihe oder zu altem Abruf", () => {
  const e = new Error("HTTP 403");
  assert.equal(carryForward({ symbol: "N225", error: e, previous: null, now: NOW }).ok, false);
  assert.equal(carryForward({ symbol: "N225", error: e, previous: Object.assign({}, prev, { points: [] }), now: NOW }).ok, false);
  assert.equal(carryForward({ symbol: "SPX", error: e, previous: prev, now: NOW }).ok, false);
  assert.equal(carryForward({ symbol: "N225", error: e, previous: Object.assign({}, prev, { representation: "STEPS" }), now: NOW }).ok, false);
  assert.equal(carryForward({ symbol: "N225", error: e, previous: Object.assign({}, prev, { fetchedAt: "2026-12-10T00:00:00Z" }), now: NOW }).ok, false);
});
