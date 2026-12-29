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
  const ref = at("2026-12-28T22:00:00Z"), k = (min, c) => ({ t: ref + min * 60000, c: String(c) });
  assert.equal(L.reference([k(-30, 1), k(-15, 27921), k(0, 5)], ref), 27921);
  assert.equal(L.reference([k(-150, 1), k(0, 5)], ref), null);
  assert.equal(L.reference(undefined, ref), null);
  assert.equal(L.change(27835, 27921).toFixed(2), "-0.31");
  assert.equal(L.change(100, null), null);
  assert.match(L.pill(null), /–/);
  assert.match(L.pill(-0.001), /vu-chg--flat/);
  assert.match(L.pill(-0.31), /vu-chg--down.*▼.*−0,31 %/);
});

test("Kurse: Zuordnung über den Namen, leere und eingestellte Märkte fallen weg", () => {
  const meta = [{ universe: [{ name: "xyz:A" }, { name: "xyz:B" }, { name: "xyz:C", isDelisted: true }] }, [{ markPx: "1.5" }, { markPx: null }, { markPx: "2" }]];
  assert.deepEqual(L.prices(meta), { "xyz:A": 1.5 });
  assert.deepEqual(L.prices(null), {});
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

test("Renditen: Orakelwert statt dünn gehandeltem Kurs; Bundesbank-Werte ohne leere Tage; Indizes stehen oben und offen", () => {
  assert.deepEqual(L.prices([{ universe: [{ name: "para:10Y" }] }, [{ markPx: "5.02", oraclePx: "5.057" }]]), { "para:10Y": 5.057 });
  assert.deepEqual(L.bund("A;TIME_PERIOD;OBS_VALUE\nx;2026-12-24;3.38\nx;2026-12-25;\nx;2026-12-28;3.41\n"), [["2026-12-24", 3.38], ["2026-12-28", 3.41]]);
  assert.deepEqual(L.bund("Fehler"), []);
  assert.match(L.pill(0.03, " Pkt."), /\+0,03 Pkt\./);
  assert.deepEqual(L.GROUPS.filter((g) => g.open).map((g) => g.id), ["indizes"]);
  assert.equal(L.GROUPS[0].id, "indizes");
});

test("Vorschau bleibt intern: noindex und nirgends verlinkt", () => {
  const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
  assert.match(read("status/maerkte-live/index.html"), /name="robots" content="noindex/);
  for (const p of ["assets/site-navigation.js", "discover/index.html", "willkommen/index.html"]) assert.ok(!read(p).includes("maerkte-live"), p);
});
