// Vorläufiger Tageskurs im Kopf (core/session-quote.js, Owner-Lesart 11.12.2026): drei Zeitpunkte
// (Sitzung läuft, nach Schluss vor dem amtlichen Schluss, nach EOD) und die Grenzen (nie Vor-/Nachbörse,
// kein Kurs bei unpassendem Vortagesschluss).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SQ = require("../session-quote.js");

// NVDA wie am 10.12.2026 (Bild der Steuerung): amtlicher Schluss 09.12. 132,82 $, Sitzung 10.12. fällt auf 125,44 $.
function snap(points, extra = {}) {
  return {
    schemaVersion: "intraday-snapshot-1.0.0", symbol: "NVDA", dataMode: "real", sessionDate: "2026-12-10",
    sessionOpen: "2026-12-10T14:30:00.000Z", sessionClose: "2026-12-10T21:00:00.000Z",
    sessionOpenLocal: "09:30", sessionCloseLocal: "16:00", closeLocal: "16:00", previousClose: 132.82,
    points, extended: { pre: [["08:00", 140]], after: [["16:30", 99]] }, publishable: true, ...extra
  };
}
const OFFICIAL_0912 = { value: 132.82, date: "2026-12-09", changePct: 2.28 };

test("SQ-1 Sitzung läuft: letzter Kurs der Hauptsitzung, vorläufig mit Uhrzeit in MEZ, gegen den Vortagesschluss", () => {
  const q = SQ.provisional(OFFICIAL_0912, snap([["09:30", 131], ["15:00", 127.5]]));
  assert.equal(q.value, 127.5);
  assert.equal(q.time, "21:00");
  assert.equal(q.zone, "MEZ");
  assert.equal(q.label, "vorläufig · Stand 21:00 Uhr MEZ");
  assert.equal(Math.round(q.changePct * 100) / 100, -4.01);
  assert.equal(q.base, 132.82);
});

test("SQ-2 nach Schluss, vor EOD: letzter regulärer Punkt (15:55 = 21:55 MEZ), Nachbörse bleibt draußen", () => {
  const q = SQ.provisional(OFFICIAL_0912, snap([["09:30", 131], ["15:55", 125.44], ["16:05", 124.9]]));
  assert.equal(q.value, 125.44);
  assert.equal(q.label, "vorläufig · Stand 21:55 Uhr MEZ");
  assert.equal(Math.round(q.changePct * 100) / 100, -5.56);
});

test("SQ-3 nach EOD: der amtliche Schluss dieser Sitzung liegt vor -> kein vorläufiger Kurs", () => {
  assert.equal(SQ.provisional({ value: 125.44, date: "2026-12-10" }, snap([["15:55", 125.44]])), null);
  assert.equal(SQ.provisional({ value: 126, date: "2026-12-11" }, snap([["15:55", 125.44]])), null);
});

test("SQ-4 nur Vorbörse (keine regulären Punkte) -> amtlicher Schluss", () => {
  assert.equal(SQ.provisional(OFFICIAL_0912, snap([["08:00", 140]])), null);
  assert.equal(SQ.provisional(OFFICIAL_0912, snap([])), null);
});

test("SQ-5 Vortagesschluss passt nicht zum veröffentlichten Schluss (fehlende Sitzung, Split) -> kein Kurs", () => {
  assert.equal(SQ.provisional(OFFICIAL_0912, snap([["15:55", 125.44]], { previousClose: 66.41 })), null);
});

test("SQ-6 kein echter oder nicht freigegebener Snapshot -> kein Kurs", () => {
  assert.equal(SQ.provisional(OFFICIAL_0912, snap([["15:55", 125.44]], { dataMode: "demo" })), null);
  assert.equal(SQ.provisional(OFFICIAL_0912, snap([["15:55", 125.44]], { publishable: false })), null);
  assert.equal(SQ.provisional(null, snap([["15:55", 125.44]])), null);
});

test("SQ-7 Sommerzeit: Uhrzeit je Datum (MESZ), kein fester Versatz", () => {
  const s = snap([["10:00", 100]], { sessionDate: "2026-07-01", sessionOpen: "2026-07-01T13:30:00.000Z", previousClose: 99 });
  const q = SQ.provisional({ value: 99, date: "2026-06-30" }, s);
  assert.equal(q.label, "vorläufig · Stand 16:00 Uhr MESZ");
});

test("SQ-8 Modulkopf: attach ersetzt einen amtlichen Schluss durch den jüngeren Sitzungskurs, live/Wochenschluss nicht", async () => {
  const shown = [];
  const head = { setPrice(p) { shown.push(p); } };
  const s = snap([["15:55", 125.44]]);
  const asked = [];
  const getJSON = async (path) => { asked.push(path); return path === "/quant/data/market/intraday/2026-12-10/ref_NVDA.json" ? s : null; };
  const identity = { securityIdForTicker: (t) => "ref_" + t };
  SQ.attach(head, "NVDA", null, { getJSON, identity, now: Date.parse("2026-12-10T22:20:00Z") });
  head.setPrice({ value: 132.82, currency: "USD", changePct: 2.28, changeLabel: "zum Vortag", kind: "close", at: "09.12.2026" });
  await new Promise((r) => setTimeout(r, 10));
  const last = shown[shown.length - 1];
  assert.equal(last.value, 125.44);
  assert.equal(last.kind, "vorläufig · Stand 21:55 Uhr MEZ");
  assert.equal(last.changeLabel, "zum Vortag");
  assert.deepEqual(asked, ["/quant/data/market/intraday/2026-12-10/ref_NVDA.json"], "kein Verzeichnis, nur die eine Sitzungsdatei");
  shown.length = 0;
  head.setPrice({ value: 130, currency: "USD", kind: "delayed", at: "21:50" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(shown.length, 1);
});

test("SQ-9 Sitzungen nach dem Schlussdatum: vor der Eröffnung und am Wochenende keine Anfrage", () => {
  // Do 10.12. 23:20 MEZ = 17:20 New York: Schluss 09.12. -> Sitzung 10.12.
  assert.deepEqual(SQ.sessionsAfter("2026-12-09", Date.parse("2026-12-10T22:20:00Z")), ["2026-12-10"]);
  // Fr 11.12. 08:00 MEZ = 02:00 New York, Schluss 10.12. veröffentlicht -> nichts zu laden
  assert.deepEqual(SQ.sessionsAfter("2026-12-10", Date.parse("2026-12-11T07:00:00Z")), []);
  // Fr 11.12. 17:00 MEZ = 11:00 New York -> Sitzung 11.12.
  assert.deepEqual(SQ.sessionsAfter("2026-12-10", Date.parse("2026-12-11T16:00:00Z")), ["2026-12-11"]);
  // Sa 12.12., Schluss Fr 11.12. -> nichts; Mo 14.12. vor der Eröffnung, Schluss Do 10.12. (EOD Fr fehlt) -> Fr
  assert.deepEqual(SQ.sessionsAfter("2026-12-11", Date.parse("2026-12-12T15:00:00Z")), []);
  assert.deepEqual(SQ.sessionsAfter("2026-12-10", Date.parse("2026-12-14T12:00:00Z")), ["2026-12-11"]);
});
