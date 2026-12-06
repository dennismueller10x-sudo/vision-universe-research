/* Staleness-Regel nach XNYS-Kalender (Steuerung 05.12.2026).
   market-quality.js zaehlte das Alter der letzten Bar in Wochentagen, assert-daily-lifecycle-health.mjs in Sitzungen nach XNYS-Kalender.
   In einer Feiertagswoche war ein Titel nach 5 Sitzungen schon "6 Tage alt": FAIL stale_last_bar, keine Faktorzeile, fuer einen Tag weder
   Karte noch Seite - waehrend die Lebenszyklus-Pruefung denselben Stand als aktuell sah. Mit der Feiertagsliste zaehlen beide gleich. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const MQ = require("../engines/market-quality.js");
const TradingSession = require("../engines/realtime/trading-session.js");
const KALENDER = JSON.parse(readFileSync(new URL("../config/market-calendar.json", import.meta.url), "utf8"));
const FEIERTAGE = KALENDER.exchanges.XNYS.holidays;

/* 300 Handelstage (Mo-Fr ohne XNYS-Feiertage) bis einschliesslich `letzter`, ruhiger Verlauf. */
function reihe(letzter) {
  const tage = [];
  for (let d = Date.parse(letzter + "T00:00:00Z"); tage.length < 300; d -= 864e5) {
    const iso = new Date(d).toISOString().slice(0, 10), w = new Date(d).getUTCDay();
    if (w !== 0 && w !== 6 && !FEIERTAGE.includes(iso)) tage.unshift(iso);
  }
  return { ticker: "T", provider: "tiingo", adjustmentStatus: "adjusted",
           bars: tage.map((date, i) => { const c = 20 + Math.sin(i / 7);
             return { date, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1e6, adjustedOpen: c, adjustedHigh: c * 1.01,
                      adjustedLow: c * 0.99, adjustedClose: c, adjustedVolume: 1e6, splitFactor: 1, dividend: 0 }; }) };
}
const urteil = (letzter, heute, holidays) => MQ.assessSeries(reihe(letzter), { today: heute, holidays }).statusReason;
/* Sitzungen nach XNYS wie assert-daily-lifecycle-health.mjs (nextTradingDay bis heute). */
function sitzungen(von, bis) {
  let n = 0;
  for (let t = von; ; ) { t = TradingSession.nextTradingDay(t, { calendar: KALENDER, exchange: "XNYS" }); if (t > bis) return n; n++; }
}

test("XS-1 Thanksgiving 2026: letzter Bar Fr 20.11., Lauf Mo 30.11. - vorher 6 Wochentage (FAIL), jetzt 5 Sitzungen (aktuell)", () => {
  assert.equal(MQ.weekdaysBetween("2026-11-20", "2026-11-30"), 6);
  assert.equal(MQ.sessionsBetween("2026-11-20", "2026-11-30", FEIERTAGE), 5);
  assert.equal(urteil("2026-11-20", "2026-11-30"), "stale_last_bar", "vorher: Wochentage");
  assert.notEqual(urteil("2026-11-20", "2026-11-30", FEIERTAGE), "stale_last_bar", "nachher: Sitzungen");
});

test("XS-2 Weihnachten 2026 (Fr 25.12.) und Karfreitag 2026 (03.04.): je ein Tag weniger, sonst gleich", () => {
  assert.equal(MQ.sessionsBetween("2026-12-18", "2026-12-28", FEIERTAGE), 5);
  assert.equal(urteil("2026-12-18", "2026-12-28", FEIERTAGE), "clean");
  assert.equal(urteil("2026-12-18", "2026-12-28"), "stale_last_bar");
  assert.equal(MQ.sessionsBetween("2026-03-27", "2026-04-06", FEIERTAGE), 5);
});

test("XS-3 wirklich veraltete Titel bleiben FAIL: 6 Sitzungen ueber den Feiertag sind 6", () => {
  assert.equal(MQ.sessionsBetween("2026-11-19", "2026-11-30", FEIERTAGE), 6);
  assert.equal(urteil("2026-11-19", "2026-11-30", FEIERTAGE), "stale_last_bar");
});

test("XS-4 ohne Feiertag aendert sich nichts, und die Zaehlung stimmt mit der Lebenszyklus-Pruefung (XNYS) ueberein", () => {
  for (const [von, bis] of [["2026-10-01", "2026-10-09"], ["2026-11-20", "2026-11-30"], ["2026-12-18", "2026-12-28"],
                            ["2026-12-24", "2027-01-04"], ["2026-03-27", "2026-04-06"], ["2026-06-30", "2026-07-08"]]) {
    assert.equal(MQ.sessionsBetween(von, bis, FEIERTAGE), sitzungen(von, bis), von + ".." + bis);
  }
  assert.equal(MQ.sessionsBetween("2026-10-01", "2026-10-09", FEIERTAGE), MQ.weekdaysBetween("2026-10-01", "2026-10-09"));
  assert.equal(MQ.sessionsBetween("2026-11-20", "2026-11-30", []), 6, "ohne Feiertagsliste: Wochentage wie bisher");
});

test("XS-5 die Erzeuger im Refresh geben den XNYS-Kalender mit", () => {
  for (const f of ["build-market-factors.mjs", "run-scale-gate.mjs", "refresh-benchmark-history.mjs"]) {
    const src = readFileSync(new URL("../../scripts/market/" + f, import.meta.url), "utf8");
    assert.match(src, /market-calendar\.json"\), "utf8"\)\)\.exchanges\.XNYS\.holidays/, f);
    const aufrufe = src.match(/MarketQuality\.assessSeries\(/g) || [];
    const mitKalender = src.match(/MarketQuality\.assessSeries\(\w+, \{ today, holidays: XNYS_HOLIDAYS/g) || [];
    assert.equal(mitKalender.length, aufrufe.length, f + ": jeder Aufruf mit Kalender");
  }
});
