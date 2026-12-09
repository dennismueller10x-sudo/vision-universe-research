/* Browser-Baustein fuer Kurse ausserhalb der Hauptsitzung (core/extended-quote.js, 24x5, nur Anzeige). */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const XQ = require("../extended-quote.js");
const calendar = require("../../quant/config/market-calendar.json");
const NACHT = Date.UTC(2026, 11, 8, 2, 5, 0);       // 07.12. 21:05 ET
const MITTAG = Date.UTC(2026, 11, 8, 17, 0, 0);     // 12:00 ET, Hauptsitzung
const item = (over) => Object.assign({ symbol: "NVDA", price: 133.4, at: "2026-12-08T02:04:00.000Z", phase: "OVERNIGHT", source: "TIINGO_24X5" }, over);
const antwort = (items) => ({ ok: true, json: async () => ({ schemaVersion: "vu-extended-quote-1.0.0", items }) });
function uhrwerk() { const q = []; return { q, setTimeout: (fn, ms) => { q.push(fn); return q.length; }, clearTimeout: () => {} }; }
const takt = () => new Promise((r) => setImmediate(r));

test("XC-1 Anzeige: Etikett, Veraenderung zum Schluss, Uhrzeit New York, Frische", () => {
  const v = XQ.view(item(), { phase: "OVERNIGHT" }, 130.87, NACHT);
  assert.equal(v.label, "Nachthandel");
  assert.equal(v.timeNy, "21:04");
  assert.equal(Math.round(v.changePct * 100) / 100, 1.93);
  assert.equal(v.fresh, true);
  assert.equal(XQ.view(item(), { phase: "OVERNIGHT" }, 130.87, NACHT + 20 * 60000).fresh, false);
});

test("XC-2 Ein Stand aus der Hauptsitzung ist der Schluss und wird nicht als Nacht-/Nachboersenkurs gezeigt", () => {
  assert.equal(XQ.view(item({ phase: "REGULAR" }), { phase: "OVERNIGHT" }, 130, NACHT), null);
  const nb = XQ.view(item({ phase: "AFTER_HOURS", at: "2026-12-08T00:58:00.000Z" }), { phase: "OVERNIGHT" }, 130, NACHT);
  assert.equal(nb.label, "Nachbörslich");
  assert.equal(XQ.view(item(), { phase: "REGULAR" }, 130, MITTAG), null);
});

test("XC-3 watch: fragt nur ausserhalb der Hauptsitzung, endet mit dem Knoten", async () => {
  const urls = [], t = uhrwerk(); let gesehen = null, alive = true;
  const stop = XQ.watch("nvda", (v) => { gesehen = v; }, { calendar, timers: t, now: () => NACHT, reference: () => 130.87,
    isAlive: () => alive, fetchImpl: async (u) => { urls.push(u); return antwort([item()]); } });
  t.q.shift()();
  await takt(); await takt(); await takt();
  assert.deepEqual(urls, ["https://live.visionuniverse.de/quote?symbols=NVDA"]);
  assert.equal(gesehen.label, "Nachthandel");
  alive = false; t.q.shift()(); await takt();
  assert.equal(urls.length, 1);
  stop();
  const u2 = [];
  const t2 = uhrwerk();
  XQ.watch("NVDA", () => {}, { calendar, timers: t2, now: () => MITTAG, fetchImpl: async (u) => { u2.push(u); return antwort([]); } });
  t2.q.shift()();
  await takt();
  assert.equal(u2.length, 0);
});

test("XC-4 ohne freigegebene Herkunft (Vorschau, lokale QA) kein Abruf; Standard-Timer laufen mit window-Bindung", async () => {
  const altFetch = globalThis.fetch, urls = [];
  globalThis.fetch = async (u) => { urls.push(u); return antwort([item()]); };
  try {
    const stop = XQ.watch("NVDA", () => {}, { calendar, now: () => NACHT });
    await takt();
    assert.equal(urls.length, 0, "ohne location.origin der Website kein Abruf");
    stop();
  } finally { globalThis.fetch = altFetch; }
  const quelle = require("node:fs").readFileSync(new URL("../extended-quote.js", import.meta.url), "utf8");
  assert.doesNotMatch(quelle, /\{\s*setTimeout:\s*setTimeout\s*,/, "setTimeout nicht ungebunden weiterreichen (WebKit)");
});

test("XC-5 erster Takt nach dem Aufbau: ein Kopf, der beim Aufruf noch nicht im Dokument haengt, beendet den Takt nicht", async () => {
  const urls = [], t = uhrwerk(); let alive = false, gesehen = null;
  XQ.watch("NVDA", (v) => { gesehen = v; }, { calendar, timers: t, now: () => NACHT, reference: () => 130.87,
    isAlive: () => alive, fetchImpl: async (u) => { urls.push(u); return antwort([item()]); } });
  assert.equal(urls.length, 0, "kein Abruf mitten im Aufbau");
  alive = true;
  t.q.shift()();
  await takt(); await takt(); await takt();
  assert.equal(urls.length, 1);
  assert.equal(gesehen.label, "Nachthandel");
});
