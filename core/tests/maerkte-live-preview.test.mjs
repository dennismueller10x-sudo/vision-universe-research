/* Interne Vorschau „Markt auf einen Blick“ (status/maerkte-live/): Bezugszeitpunkt, Phasen, fehlende Werte. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("../../status/maerkte-live/maerkte-live.js");
const at = (s) => Date.parse(s);
const iso = (ms) => new Date(ms).toISOString().slice(0, 16);

test("Bezug ist der letzte Werktagsschluss 17 Uhr New York, auch am Wochenende und nach der Zeitumstellung", () => {
  assert.equal(iso(L.lastClose(at("2026-12-29T12:35:00Z"))), "2026-12-28T22:00");
  assert.equal(iso(L.lastClose(at("2026-12-29T22:00:00Z"))), "2026-12-29T22:00");
  for (const t of ["2026-12-26T12:00:00Z", "2026-12-27T23:30:00Z", "2026-12-28T21:59:00Z"]) assert.equal(iso(L.lastClose(at(t))), "2026-12-25T22:00", t);
  assert.equal(iso(L.lastClose(at("2026-07-01T12:00:00Z"))), "2026-06-30T21:00");
  assert.equal(iso(L.lastClose(at("2026-03-08T20:00:00Z"))), "2026-03-06T22:00");
});

test("Phase: offen, Pause 17 bis 18 Uhr, Wochenende", () => {
  const p = (s) => L.phase(at(s));
  assert.equal(p("2026-12-29T12:35:00Z"), "OPEN");
  assert.equal(p("2026-12-29T22:30:00Z"), "BREAK");
  assert.equal(p("2026-12-25T22:00:00Z"), "WEEKEND");
  assert.equal(p("2026-12-27T22:59:00Z"), "WEEKEND");
  assert.equal(p("2026-12-27T23:00:00Z"), "OPEN");
});

test("Veränderung nur mit belegtem Bezug: Kerze vor dem Schluss, nicht älter als zwei Stunden", () => {
  const ref = at("2026-12-28T22:00:00Z"), k = (min, c) => [ref + min * 60000, c];
  assert.equal(L.reference([k(-30, 1), k(-15, 27921), k(0, 5)], ref), 27921);
  assert.equal(L.reference([k(-150, 1), k(0, 5)], ref), null);
  assert.equal(L.reference(undefined, ref), null);
  assert.equal(L.change(27835, 27921).toFixed(2), "-0.31");
  assert.equal(L.change(100, null), null);
  assert.match(L.pill(null), /–/);
  assert.match(L.pill(-0.001), /vu-chg--flat/);
  assert.match(L.pill(-0.31), /vu-chg--down.*▼.*−0,31 %/);
});

test("Listenschnitt nur, wenn jede Aktie einen Wert hat; höchstens 20 Aktien je Karte (Grenze des Kursdienstes), keine doppelt", () => {
  assert.equal(L.average([1, 3]), 2);
  assert.equal(L.average([1, null]), null);
  assert.equal(L.average([]), null);
  for (const g of L.GROUPS) assert.ok(g.rows.filter((r) => r.stock).length <= 20, g.id);
  assert.equal(new Set(L.STOCKS).size, L.STOCKS.length, "Aktie doppelt");
});

test("Ausreißer neben enger Geld-Brief-Spanne wird durch deren Mitte ersetzt, sonst gilt der letzte Kurs", () => {
  assert.equal(L.shown({ price: 506.53, bid: 503.6, ask: 503.8 }).toFixed(2), "503.70");
  assert.equal(L.shown({ price: 503.69, bid: 503.66, ask: 503.71 }), 503.69);
  assert.equal(L.shown({ price: 43.59, bid: 38.85, ask: 46.58 }), 43.59);
  assert.equal(L.shown({ price: 10, bid: null, ask: null }), 10);
  assert.equal(L.shown(undefined), null);
});

test("Indizes stehen oben und offen; DAX und Dow sind dabei, Russell und Fonds nicht als Zeile", () => {
  assert.match(L.pill(0.03, " Pkt."), /\+0,03 Pkt\./);
  assert.deepEqual(L.GROUPS.filter((g) => g.open).map((g) => g.id), ["indizes"]);
  assert.deepEqual(L.GROUPS[0].rows.map((r) => r.name), ["US-Tech 100", "S&P 500", "Dow Jones", "DAX", "Nikkei 225"]);
});

test("Zeiträume: kurz aus dem Markt, lang aus dem Fonds; US-Tech 100 hat ein eigenes Jahr, der S&P 500 noch nicht", () => {
  const z = (name) => L.ranges(L.ROWS.find((r) => r.name === name)).map((r) => r.id + (r.fund ? " Fonds" : ""));
  assert.deepEqual(z("US-Tech 100"), ["1T", "1W", "1M", "1J", "10J Fonds"]);
  assert.deepEqual(z("S&P 500"), ["1T", "1W", "1M", "1J Fonds", "10J Fonds"]);
  assert.deepEqual(z("DAX"), ["1J Fonds", "10J Fonds"]);
  assert.deepEqual(z("Nikkei 225"), ["1T", "1W", "1M"]);
});

test("Fonds: nur Prozent ab null, nie der Fondskurs; zu kurze oder kaputte Reihen bleiben leer", () => {
  const n = 600, reihe = (v) => ({ price: { weekly: { t0: "2015-01-02", dt: v.map((_, i) => (i ? 7 : 0)), v }, daily: { t0: "2025-12-23", dt: [0, 180, 185], v: [600, 630, 660] } } });
  const p = L.percentSeries(reihe(Array.from({ length: n }, (_, i) => 100 + i * 10)), "QQQ", 10);
  assert.equal(p[0][1], 0); assert.ok(p.at(-1)[1] > 0);
  const jahr = L.percentSeries(reihe([1, 2]), "SPY", 1);
  assert.equal(jahr.at(-1)[0], "2026-12-23"); assert.equal(jahr.at(-1)[1].toFixed(2), "10.00");
  assert.deepEqual(L.percentSeries(reihe([100, 110, 120]), "QQQ", 10), []);
  assert.deepEqual(L.percentSeries({ X: { serie: { von: "2016-12-29", bis: "2026-12-29", w: [100, 0, 200] } } }, "X", 10), []);
  assert.equal(L.percentSeries({ X: { serie: { von: "2016-12-29", bis: "2026-12-29", w: [100, 150, 220] } } }, "X", 10).at(-1)[1].toFixed(0), "120");
  assert.deepEqual(L.percentSeries(null, "QQQ", 10), []);
});

test("DAX-Fonds liegt in derselben Ablage, die die ETF-Welt benutzt", () => {
  const src = readFileSync(new URL("../../vorsorge/ui/etfwelt.js", import.meta.url), "utf8");
  assert.match(src, /SHARDS = 128;/);
  assert.equal(L.fundUrl("DE0005933931"), "/vorsorge/data/ucits/d/100.json");
  assert.equal(L.fundUrl("QQQ"), "/vorsorge/data/series/QQQ.json");
});

test("Der Browser fragt nur eigene Adressen, keinen fremden Anbieter", () => {
  const src = readFileSync(new URL("../../status/maerkte-live/maerkte-live.js", import.meta.url), "utf8");
  assert.deepEqual([...new Set(src.match(/https?:\/\/[^'"\s/)]+/g))], ["https://live.visionuniverse.de"]);
});

test("Vorschau bleibt intern: noindex und nirgends verlinkt", () => {
  const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
  assert.match(read("status/maerkte-live/index.html"), /name="robots" content="noindex/);
  for (const p of ["assets/site-navigation.js", "discover/index.html", "willkommen/index.html"]) assert.ok(!read(p).includes("maerkte-live"), p);
});
