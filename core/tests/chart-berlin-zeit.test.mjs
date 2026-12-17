import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const CS = createRequire(import.meta.url)("../chart-standard.js");

test("BZ-1 New York -> Berlin je Datum: 6 Stunden, in den Wochen mit versetzter Umstellung nur 5", () => {
  const f = (d, t) => { const b = CS.berlinFromNy(d, t); return b.date + " " + b.time + " " + b.zone; };
  assert.equal(f("2026-12-10", "09:30"), "2026-12-10 15:30 MEZ");   /* Winter */
  assert.equal(f("2026-12-10", "16:00"), "2026-12-10 22:00 MEZ");
  assert.equal(f("2026-07-01", "09:30"), "2026-07-01 15:30 MESZ");  /* Sommer */
  assert.equal(f("2026-03-10", "09:30"), "2026-03-10 14:30 MEZ");   /* USA schon Sommerzeit, Deutschland noch nicht: 5 h */
  assert.equal(f("2026-03-27", "16:00"), "2026-03-27 21:00 MEZ");
  assert.equal(f("2026-10-28", "09:30"), "2026-10-28 14:30 MEZ");   /* Deutschland seit 25.10. Winterzeit, USA bis 01.11. Sommerzeit: 5 h */
});

test("BZ-1b Oktober/November: Deutschland stellt am 25.10.2026 um, die USA am 01.11.2026", () => {
  assert.equal(CS.berlinFromNy("2026-10-28", "09:30").time, "14:30");
  assert.equal(CS.berlinFromNy("2026-10-28", "09:30").zone, "MEZ");
  assert.equal(CS.berlinFromNy("2026-10-23", "09:30").time, "15:30");
  assert.equal(CS.berlinFromNy("2026-10-23", "09:30").zone, "MESZ");
  assert.equal(CS.berlinFromNy("2026-11-02", "09:30").time, "15:30");
});

test("BZ-2 Sitzungsgrenzen aus Eroeffnung und Schluss umgerechnet, nicht +6 Stunden; der Snapshot bleibt New York", () => {
  const snap = { sessionDate: "2026-03-10", sessionOpenLocal: "09:30", sessionCloseLocal: "16:00", timezone: "America/New_York",
    points: [["09:30", 100], ["09:35", 101], ["15:55", 102]] };
  const before = JSON.stringify(snap);
  const b = CS.berlinSession(snap);
  assert.equal(b.open.iso, "2026-03-10T14:30:00");
  assert.equal(b.close.iso, "2026-03-10T21:00:00");
  assert.deepEqual(b.points.map((p) => p[0]), ["2026-03-10T14:30:00", "2026-03-10T14:35:00", "2026-03-10T20:55:00"]);
  assert.deepEqual(b.points.map((p) => p[1]), [100, 101, 102]);
  assert.equal(b.zone, "MEZ");
  assert.match(b.zoneNote, /deutsche Zeit \(MEZ\).*New York/);
  assert.equal(JSON.stringify(snap), before, "Snapshot nicht veraendert");
});

test("BZ-3 Nachthandel: das Berliner Datum springt mit; der New-Yorker Handelstag bleibt", () => {
  const b = CS.berlinFromNy("2026-12-10", "20:30");
  assert.equal(b.date, "2026-12-11"); assert.equal(b.time, "02:30"); assert.equal(b.dayShift, 1);
  const v = CS.extendedView({ usage: "DISPLAY_ONLY", points: [
    ["2026-12-10T21:15:00.000Z", 100, "AFTER_HOURS"], ["2026-12-11T02:04:00.000Z", 101, "OVERNIGHT"], ["2026-12-10T15:00:00.000Z", 99, "REGULAR"]] });
  assert.deepEqual(v.segments.map((s) => s.phase), ["AFTER_HOURS", "OVERNIGHT"], "Hauptsitzung wird verworfen");
  assert.equal(v.segments[1].points[0][0], "2026-12-11T03:04:00");
  assert.equal(v.last.label, "Nachthandel 03:04 Uhr MEZ");
  assert.ok(!("price" in { label: v.last.label }), "Beschriftung ohne Kurs");
});

test("BZ-4 Anzeige ohne Eingang in Reihe: ohne DISPLAY_ONLY oder ohne erweiterte Punkte null", () => {
  assert.equal(CS.extendedView(null), null);
  assert.equal(CS.extendedView({ usage: "TRADE", points: [["2026-12-10T21:15:00Z", 1, "AFTER_HOURS"]] }), null);
  assert.equal(CS.extendedView({ usage: "DISPLAY_ONLY", points: [["2026-12-10T15:00:00Z", 1, "REGULAR"]] }), null);
});

test("BZ-5 drei Welten, ein Helfer: Quant/Technical rufen berlinSession/berlinFromNy aus dem Standard, keine eigene Rechnung", () => {
  const q = readFileSync(new URL("../../quant/app/chart.js", import.meta.url), "utf8");
  assert.match(q, /berlinSession/);
  assert.match(q, /berlinFromNy/);
  assert.match(q, /extendedView/);
  assert.ok(!/Uhr New York" : ""\)/.test(q.replace(/\(t \? t \+ " Uhr New York" : ""\)/, "")), "keine feste New-York-Beschriftung ausser dem Rueckfall");
  assert.ok(!/\+ 6 \* 36e5|\+ 6\s*\*\s*3600/.test(q + readFileSync(new URL("../chart-standard.js", import.meta.url), "utf8")), "kein fester Aufschlag von 6 Stunden");
});

test("BZ-6 Version des Standards", () => { assert.equal(CS.VERSION, "chart-standard-1.9.0"); });
