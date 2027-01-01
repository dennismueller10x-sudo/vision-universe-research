// Regression zu Lauf 51445783669 (Europe Discover Close refresh, 23.12.2026 21:47 UTC, "Missing expected rejection").
//
// Ursache: die Szenario-Tests des Refresh (europe-discover-refresh, -schedule, -known-invalid) nahmen die Live-Veroeffentlichung als
// Ausgangsstand und "juengster Schluss + 10 Tage" als Laufdatum. Ein gehaltener Titel wird erst gesperrt, wenn das Frischetor ihn
// als veraltet sieht (mehr als 3 Sitzungen, Fiscal-Titel mehr als 7). Mit Schluss 23.12.2026 lag das Laufdatum auf dem 02.01.2027,
// dazwischen an vier Handelsplaetzen nur 3 Sitzungen: nichts wurde gesperrt, die erwartete Abbruchregel griff nicht. Das Tor
// rechnet richtig; der Test hing am Kalender. Seither ist der Ausgangsstand eingefroren. Dieser Test haelt fest, dass er es bleibt.
// Liest keine Live-Daten und keine Uhr.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mountEuropeBeforeParisMigration } from "../../scripts/marketstack/tests/fixtures/europe-before-paris-migration/mount.mjs";
import { loadBaseline, isFiscalCloseSource } from "../../scripts/marketstack/europe-discover-refresh.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../europe-exchange-calendar.js"), Sessions = require("../europe-session-proof.js");
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const fx = mountEuropeBeforeParisMigration(); after(() => fx.cleanup());
const b = await loadBaseline(ROOT, fx.dir);
const newest = b.catalog.securities.map((s) => s.listings[0].discoverChart.lastDate).sort().at(-1);
const RUN = "2026-12-28T18:00:00.000Z";
const completedAfter = (mic, from, now) => Calendar.sessions(mic, from, now.slice(0, 10)).filter((x) => x.date > from && Date.parse(x.close) <= Date.parse(now)).length;

test("FB-1 · der eingefrorene Ausgangsstand und sein Laufdatum sind fest", () => {
  assert.equal(fx.meta.sourceCommit, "d7a88759099a400142e17022b61b6577dc90790d");
  assert.equal(newest, "2026-12-18");
  assert.equal(new Date(Date.parse(newest) + 10 * 86400000).toISOString().slice(0, 10) + "T18:00:00.000Z", RUN);
  assert.ok(!fx.dir.startsWith(ROOT), "Ausgangsstand liegt ausserhalb des Repositories");
});

test("FB-2 · zum Laufdatum ist jeder Titel aelter als die Frischegrenze; kein Fiscal-Titel haengt am zweiten Preisweg", () => {
  for (const s of b.catalog.securities) { const l = s.listings[0]; assert.ok(completedAfter(l.mic, l.discoverChart.lastDate, RUN) > 3, s.securityId); }
  assert.equal(b.catalog.securities.filter(isFiscalCloseSource).length, 0);
  // Dasselbe ueber das Produkt: unveraendert neu bewertet, ist zum Laufdatum jeder Titel STALE.
  const projected = Sessions.refreshCatalog(b.catalog, b.calendar, { now: RUN });
  assert.deepEqual([...new Set(projected.securities.map((s) => s.listings[0].discoverChart.freshness))], ["STALE"]);
});

test("FB-3 · die Konstellation des Fehllaufs: Schluss 23.12.2026, Laufdatum 02.01.2027, an vier Plaetzen nur 3 Sitzungen", () => {
  const now = "2027-01-02T18:00:00.000Z";
  for (const mic of ["XETR", "XCSE", "XSTO", "XSWX"]) assert.equal(completedAfter(mic, "2026-12-23", now), 3, mic);
  // Drei Sitzungen Rueckstand sind DELAYED, nicht STALE (Frischegrenze unveraendert): deshalb wurde am 23.12. nichts gesperrt.
  for (const mic of ["XAMS", "XPAR"]) assert.ok(completedAfter(mic, "2026-12-23", now) > 3, mic);
});

test("FB-4 · die drei Refresh-Testdateien nehmen den eingefrorenen Stand als Ausgangsstand, nie die Live-Veroeffentlichung", () => {
  for (const f of ["europe-discover-refresh", "europe-discover-schedule", "europe-discover-known-invalid"]) {
    const src = readFileSync(join(ROOT, "core/tests", f + ".test.mjs"), "utf8");
    assert.match(src, /async function base\(\)\{return baseline\?\?=await R\.loadBaseline\(root,FX\);\}/, f);
    const calls = src.match(/R\.refreshPublication\(\{[^\n]*?\bout\b/g) || [];
    assert.ok(calls.length > 0, f);
    for (const c of calls) assert.match(c, /baselineDir:FX/, f + ": refreshPublication ohne baselineDir");
  }
});
