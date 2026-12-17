/* Handelsphase rund um die Uhr (market-hours.js#extendedPhaseAt, Owner-Auftrag 08.12.2026, Tiingo 24x5).
   Reine Anzeigefrage: sessionAt() bleibt unveraendert (ADR-002). */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const MH = require("../engines/realtime/market-hours.js");
const calendar = require("../config/market-calendar.json");
const at = (iso) => MH.extendedPhaseAt(iso, { calendar });

test("EP-1 Phasen eines normalen Handelstags (Winterzeit, ET = UTC-5)", () => {
  assert.deepEqual([at("2026-12-08T02:00:00Z").phase, at("2026-12-08T02:00:00Z").sessionDate], ["OVERNIGHT", "2026-12-08"]);
  assert.equal(at("2026-12-08T08:59:00Z").phase, "OVERNIGHT");
  assert.equal(at("2026-12-08T09:00:00Z").phase, "PRE_MARKET");
  assert.equal(at("2026-12-08T14:29:00Z").phase, "PRE_MARKET");
  assert.equal(at("2026-12-08T14:30:00Z").phase, "REGULAR");
  assert.equal(at("2026-12-08T21:00:00Z").phase, "AFTER_HOURS");
  const abend = at("2026-12-09T01:00:00Z");
  assert.deepEqual([abend.phase, abend.sessionDate, abend.label], ["OVERNIGHT", "2026-12-09", "Nachthandel"]);
});

test("EP-2 Wochenende: Fr 20:00 ET zu, So 20:00 ET Nachthandel fuer Montag", () => {
  assert.deepEqual([at("2026-12-12T01:00:00Z").phase, at("2026-12-12T01:00:00Z").closedReason], ["CLOSED", "weekend"]);
  assert.equal(at("2026-12-12T15:00:00Z").phase, "CLOSED");
  assert.equal(at("2026-12-14T00:59:00Z").phase, "CLOSED");
  const so = at("2026-12-14T01:00:00Z");
  assert.deepEqual([so.phase, so.sessionDate], ["OVERNIGHT", "2026-12-14"]);
});

test("EP-3 Feiertag und verkuerzter Tag: keine Nacht vor dem Feiertag, Nachboerse bis 17:00", () => {
  assert.equal(at("2026-12-24T17:00:00Z").phase, "REGULAR");          // 12:00 ET
  assert.equal(at("2026-12-24T19:00:00Z").phase, "AFTER_HOURS");      // 14:00 ET, Schluss 13:00
  assert.deepEqual([at("2026-12-24T23:00:00Z").phase, at("2026-12-24T23:00:00Z").closedReason], ["CLOSED", "holiday"]);
  assert.deepEqual([at("2026-12-25T02:00:00Z").phase, at("2026-12-25T02:00:00Z").closedReason], ["CLOSED", "holiday"]);
  assert.equal(at("2026-12-25T15:00:00Z").phase, "CLOSED");
});

test("EP-4 Sommerzeit: dieselben Ortszeiten (ET = UTC-4)", () => {
  assert.equal(at("2026-07-14T13:30:00Z").phase, "REGULAR");
  assert.equal(at("2026-07-14T08:00:00Z").phase, "PRE_MARKET");
  assert.equal(at("2026-07-15T00:00:00Z").phase, "OVERNIGHT");
});

test("EP-5 Pause ist einstellbar und gilt nicht als Handel; sessionAt bleibt unberuehrt", () => {
  const cal = JSON.parse(JSON.stringify(calendar));
  cal.exchanges.XNYS.sessions.OVERNIGHT = { start: "21:00", end: "04:00", pauseStart: "20:00" };
  const p = MH.extendedPhaseAt("2026-12-09T01:30:00Z", { calendar: cal });
  assert.deepEqual([p.phase, p.isTrading, p.sessionDate], ["PAUSE", false, "2026-12-09"]);
  assert.equal(MH.sessionAt("2026-12-08T02:00:00Z", { calendar }).phase, "CLOSED");
  assert.equal(MH.sessionAt("2026-12-08T22:00:00Z", { calendar }).phase, "AFTER");
});
