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
const IX = { entries: { NVDA: { path: "/quant/data/market/intraday/2026-12-10/ref_NVDA.json", sessionDate: "2026-12-10" } }, available: { "2026-12-10": ["NVDA", "RNG"] } };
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
  const getJSON = async (path) => { asked.push(path); return path.endsWith("/index.json") ? IX : path === "/quant/data/market/intraday/2026-12-10/ref_NVDA.json" ? s : null; };
  const identity = { securityIdForTicker: (t) => "ref_" + t };
  SQ.attach(head, "NVDA", null, { getJSON, identity, now: Date.parse("2026-12-10T22:20:00Z") });
  head.setPrice({ value: 132.82, currency: "USD", changePct: 2.28, changeLabel: "zum Vortag", kind: "close", at: "09.12.2026" });
  await new Promise((r) => setTimeout(r, 10));
  const last = shown[shown.length - 1];
  assert.equal(last.value, 125.44);
  assert.equal(last.kind, "vorläufig · Stand 21:55 Uhr MEZ");
  assert.equal(last.changeLabel, "zum Vortag");
  assert.deepEqual(asked, ["/quant/data/market/intraday/index.json", "/quant/data/market/intraday/2026-12-10/ref_NVDA.json"], "nur die Datei, die das Verzeichnis nennt");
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

test("SQ-10 Spannen gegen den vorläufigen Kurs, nie gemischt (Steuerung 11.12.2026)", () => {
  // Befund 11.12., 16:03 MEZ: Kopf 124,52 $ (vorläufig), 1J-Pille −32,11 % gegen den Schluss 125,57 $.
  const q = { value: 124.52, base: 125.57, changePct: (124.52 / 125.57 - 1) * 100 };
  const start = 125.57 / (1 - 0.3211);
  const r1j = SQ.rangePct({ id: "1J", pct: -32.11 }, q);
  assert.ok(Math.abs(r1j - (124.52 / start - 1) * 100) < 1e-9, "1J vom ersten Punkt bis zum vorläufigen Kurs");
  assert.equal(Math.round(r1j * 100) / 100, -32.68);
  assert.equal(SQ.rangePct({ id: "1T", pct: 1.5 }, q), q.changePct);
  assert.equal(SQ.rangePct({ id: "1D", pct: 1.5 }, q), q.changePct);
  assert.equal(SQ.rangePct({ id: "1J", pct: -32.11 }, null), -32.11, "ohne vorläufigen Kurs bleibt die Chart-Spanne");
  assert.equal(SQ.rangePct({ id: "1J", pct: null }, q), null);
});

test("SQ-11 Modulkopf: setRange folgt dem vorläufigen Kurs, auch wenn die Spanne vor dem Kurs kam", async () => {
  const prices = [], ranges = [];
  const head = { setPrice(p) { prices.push(p); }, setRange(r) { ranges.push(r); } };
  const s = snap([["15:55", 125.44]]);
  const getJSON = async (path) => path.endsWith("/index.json") ? IX : path === "/quant/data/market/intraday/2026-12-10/ref_NVDA.json" ? s : null;
  SQ.attach(head, "NVDA", null, { getJSON, identity: { securityIdForTicker: (t) => "ref_" + t }, now: Date.parse("2026-12-10T22:20:00Z") });
  head.setRange({ id: "1J", pct: -30, label: "1 Jahr · seit 10.12.2025" });
  assert.equal(ranges.at(-1).pct, -30, "vor dem vorläufigen Kurs unverändert");
  head.setPrice({ value: 132.82, currency: "USD", changePct: 2.28, kind: "close", date: "2026-12-09" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(prices.at(-1).value, 125.44);
  const want = (0.7 * 125.44 / 132.82 - 1) * 100;
  assert.ok(Math.abs(ranges.at(-1).pct - want) < 1e-9, "1J gegen den vorläufigen Kurs");
  assert.equal(ranges.at(-1).label, "1 Jahr · seit 10.12.2025");
  head.setRange({ id: "1T", pct: 9, label: "1 Tag · zum Vortag" });
  assert.ok(Math.abs(ranges.at(-1).pct - (125.44 / 132.82 - 1) * 100) < 1e-9);
  head.setPrice({ value: 125.44, currency: "USD", changePct: -5.56, kind: "close", date: "2026-12-10" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ranges.at(-1).pct, 9, "amtlicher Schluss: Chart-Spanne unverändert");
});

test("SQ-12 kein blinder Abruf: ein Titel ohne Datei der Sitzung (nicht im Verzeichnis) löst keine 404-Anfrage aus", async () => {
  const asked = [];
  const getJSON = async (path) => { asked.push(path); return path.endsWith("/index.json") ? IX : null; };
  const opt = { getJSON, identity: { securityIdForTicker: (t) => "ref_" + t }, now: Date.parse("2026-12-10T22:20:00Z") };
  assert.equal(await SQ.loadSnapshot("VSTM", "2026-12-09", opt), null);
  assert.deepEqual(asked, ["/quant/data/market/intraday/index.json"]);
  // Vor der Eröffnung (Schluss aktuell): nicht einmal das Verzeichnis.
  asked.length = 0;
  assert.equal(await SQ.loadSnapshot("NVDA", "2026-12-10", { ...opt, now: Date.parse("2026-12-11T07:00:00Z") }), null);
  assert.deepEqual(asked, []);
  // Eintrag der Sitzung, die schon amtlich ist: kein Abruf der Datei.
  asked.length = 0;
  assert.equal(await SQ.loadSnapshot("RNG", "2026-12-10", { ...opt, now: Date.parse("2026-12-11T16:00:00Z") }), null);
  assert.deepEqual(asked, ["/quant/data/market/intraday/index.json"]);
});
