/* GET /quote/bars (24x5-Verlauf ausserhalb der Hauptsitzung, nur Anzeige; worker/src/extended-bars.mjs, Owner-Auftrag 10.12.2026). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { installiereLaufzeit } from "./harness.mjs";

installiereLaufzeit();
const B = await import("../src/extended-bars.mjs");
const worker = (await import("../src/index.mjs")).default;
const ORIGIN = "https://research.visionuniverse.de";
const anfrage = (pfad, origin) => new Request("https://live.visionuniverse.de" + pfad, { headers: origin === null ? {} : { Origin: origin || ORIGIN, "CF-Connecting-IP": "5.6.7.8" } });
const bar = (iso, close) => ({ date: iso, open: close, high: close, low: close, close });
/* Di 08.12.: Hauptsitzung 14:30-21:00 UTC, Nachboerse bis 01:00 UTC, dann Nachthandel fuer den 09.12., Vorboerse ab 09:00 UTC. */
const BARS = [
  bar("2026-12-08T20:55:00.000Z", 130.9),   // Hauptsitzung 08.12. (letzter Balken)
  bar("2026-12-08T21:05:00.000Z", 131.0),   // Nachboerse
  bar("2026-12-09T02:00:00.000Z", 131.5),   // Nachthandel (gehoert zum 09.12.)
  bar("2026-12-09T09:30:00.000Z", 132.0),   // Vorboerse 09.12.
  bar("2026-12-09T14:35:00.000Z", 132.5),   // Hauptsitzung 09.12.
  bar("2026-12-09T21:10:00.000Z", 132.9)    // Nachboerse 09.12.
];

test("XB-1 Vorboerse: Verlauf seit dem Schluss der Vortagssitzung, ohne Hauptsitzungsbalken", () => {
  const r = B.extendedPoints(BARS, Date.UTC(2026, 11, 9, 10, 0));
  assert.equal(r.afterSession, "2026-12-08");
  assert.deepEqual(r.points.map((p) => [p[1], p[2]]), [[131.0, "AFTER_HOURS"], [131.5, "OVERNIGHT"], [132.0, "PRE_MARKET"]]);
});

test("XB-2 Hauptsitzung zeigt Vorabend und Vorboerse; Nachboerse beginnt nach dem eigenen Schluss; nichts aus der Zukunft", () => {
  const mittag = B.extendedPoints(BARS, Date.UTC(2026, 11, 9, 15, 0));
  assert.equal(mittag.afterSession, "2026-12-08");
  assert.equal(mittag.points.length, 3);
  const abend = B.extendedPoints(BARS, Date.UTC(2026, 11, 9, 21, 30));
  assert.equal(abend.afterSession, "2026-12-09");
  assert.deepEqual(abend.points.map((p) => p[1]), [132.9]);
  assert.deepEqual(B.extendedPoints([], Date.UTC(2026, 11, 9, 10, 0)), { afterSession: null, points: [] });
});

test("XB-3 Worker: /quote/bars nur fuer eigene Urspruenge, gueltiges Symbol, 24x5-Pfad, Schluessel nie in der Antwort", async () => {
  const aufrufe = [];
  const env = { TIINGO_API_KEY: "geheim-0815", __now: () => Date.UTC(2026, 11, 9, 10, 0),
    __fetch: async (url) => { aufrufe.push(url); return new Response(JSON.stringify(BARS), { status: 200 }); } };
  assert.equal((await worker.fetch(anfrage("/quote/bars?symbol=NVDA", "https://evil.example"), env, {})).status, 403);
  assert.equal((await worker.fetch(anfrage("/quote/bars?symbol=<x>"), env, {})).status, 400);
  const ok = await worker.fetch(anfrage("/quote/bars?symbol=nvda"), env, {});
  assert.equal(ok.status, 200);
  const text = await ok.text(), d = JSON.parse(text);
  assert.ok(!text.includes("geheim-0815"));
  assert.equal(d.schemaVersion, "vu-extended-bars-1.0.0"); assert.equal(d.usage, "DISPLAY_ONLY"); assert.equal(d.state, "AVAILABLE");
  assert.equal(d.points.length, 3);
  assert.match(aufrufe[0], /\/tiingo\/equity\/intraday\/nvda\/prices\?startDate=2026-12-05&resampleFreq=5min&afterHours=true/);
});

test("XB-9 Tagesmodus (Variante G): alle Balken ausserhalb der Hauptsitzung, die zum Handelstag gehoeren", async () => {
  const r = B.dayPoints(BARS, "2026-12-09", Date.UTC(2026, 11, 9, 22, 0));
  assert.equal(r.day, "2026-12-09");
  assert.deepEqual(r.points.map((p) => [p[1], p[2]]), [[131.5, "OVERNIGHT"], [132.0, "PRE_MARKET"], [132.9, "AFTER_HOURS"]]);
  assert.deepEqual(B.dayPoints(BARS, "2026-12-08", Date.UTC(2026, 11, 9, 22, 0)).points.map((p) => p[1]), [131.0]);
  assert.equal(B.parseDay("2026-12-09", Date.UTC(2026, 11, 9, 22, 0)), "2026-12-09");
  assert.equal(B.parseDay("2026-11-01", Date.UTC(2026, 11, 9, 22, 0)), null);
  assert.equal(B.parseDay("gestern", Date.UTC(2026, 11, 9, 22, 0)), null);
  const aufrufe = [];
  const env = { TIINGO_API_KEY: "geheim-0815", __now: () => Date.UTC(2026, 11, 9, 22, 0),
    __fetch: async (url) => { aufrufe.push(String(url)); return new Response(JSON.stringify(BARS), { status: 200 }); } };
  const res = await worker.fetch(anfrage("/quote/bars?symbol=nvda&day=2026-12-09"), env, {});
  const d = await res.json();
  assert.equal(res.status, 200);
  assert.equal(d.day, "2026-12-09");
  assert.equal(d.points.length, 3);
  assert.match(aufrufe[0], /startDate=2026-12-08&endDate=2026-12-10/);
  const falsch = await worker.fetch(anfrage("/quote/bars?symbol=nvda&day=1999-01-01"), env, {});
  assert.equal(falsch.status, 400);
});
