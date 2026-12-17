// Vertrag expectLive (core/registry/domains.json): eine Datenart, die AN sein soll, darf auf der Seite nicht still DISABLED sein.
// Anlass: Company Intelligence war ab 08.11.2026 17:27 UTC live aus (Fail-closed-Rollback des Refresh 42493495646), ohne Alarm.
// Seit der Abschaltung von Company Intelligence (Owner 17.12.2026) traegt keine Datenart expectLive; die Regel in core/health.js
// und scripts/core/expect-live.mjs bleibt fuer die naechste. Die Tests pruefen sie an einer gedachten Datenart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { checkExpectLive } from "../../scripts/core/expect-live.mjs";

const require = createRequire(import.meta.url);
const Health = require("../health.js");
const registry = JSON.parse(readFileSync(new URL("../registry/domains.json", import.meta.url), "utf8"));
const ci = { id: "beispielLive", label: "Beispiel", layer: "CONTENT", group: "Content", critical: false, artifact: "/beispiel/data/index.json",
  timestamp: [], records: "companies", disabledWhen: { path: "state", equals: "DISABLED" }, expectLive: true };
const ctx = (target) => ({ now: new Date("2026-11-09T12:00:00Z"), target });

test("EL-1 · expectLive nur mit disabledWhen; ein Monitor ruft den Check auf, sobald eine Datenart ihn traegt", () => {
  const live = registry.domains.filter((d) => d.expectLive === true);
  for (const d of live) assert.ok(d.disabledWhen && d.disabledWhen.path, d.id + ": expectLive ohne disabledWhen");
  if (live.length) assert.match(readFileSync(new URL("../../.github/workflows/freshness-monitor.yml", import.meta.url), "utf8"), /node scripts\/core\/expect-live\.mjs --site=/);
});

test("EL-2 · auf der Seite: DISABLED trotz expectLive ist FAILED, nicht DISABLED", () => {
  const r = Health.assessDomain(ci, { ok: true, data: { state: "DISABLED" } }, ctx("site"));
  assert.equal(r.status, "FAILED");
  assert.equal(r.reason, "DISABLED_BUT_EXPECTED_LIVE");
});

test("EL-3 · im Repository bleibt der DISABLED-Platzhalter DISABLED (kein Fehlalarm in core-ci)", () => {
  const r = Health.assessDomain(ci, { ok: true, data: { state: "DISABLED" } }, ctx("repository"));
  assert.equal(r.status, "DISABLED");
});

test("EL-4 · ohne expectLive bleibt DISABLED ein Sollzustand", () => {
  const d = { ...ci, expectLive: false };
  assert.equal(Health.assessDomain(d, { ok: true, data: { state: "DISABLED" } }, ctx("site")).status, "DISABLED");
});

test("EL-5 · checkExpectLive: an = ok, aus oder unlesbar = Befund; ohne Datenart mit expectLive kein Befund", () => {
  const reg = { domains: [ci] };
  assert.equal(checkExpectLive(reg, { [ci.artifact]: { ok: true, data: { state: "AVAILABLE", companies: 4934 } } }, Health).ok, true);
  const aus = checkExpectLive(reg, { [ci.artifact]: { ok: true, data: { state: "DISABLED" } } }, Health);
  assert.equal(aus.ok, false);
  assert.equal(aus.rows[0].reason, "DISABLED_BUT_EXPECTED_LIVE");
  assert.equal(checkExpectLive(reg, { [ci.artifact]: { ok: false, error: "HTTP 404" } }, Health).ok, false);
  assert.deepEqual(checkExpectLive({ domains: [] }, {}, Health), { ok: true, rows: [] });
});
