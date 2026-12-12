/* Browser-Baustein fuer Kurse ausserhalb der Hauptsitzung (core/extended-quote.js, 24x5, nur Anzeige). */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const XQ = require("../extended-quote.js");
const calendar = require("../../quant/config/market-calendar.json");
const NACHT = Date.UTC(2026, 11, 8, 2, 5, 0);       // 07.12. 21:05 ET
const MITTAG = Date.UTC(2026, 11, 8, 17, 0, 0);     // 12:00 ET, Hauptsitzung
const item = (over) => Object.assign({ symbol: "NVDA", price: 133.4, at: "2026-12-08T02:04:00.000Z", phase: "OVERNIGHT", prevDate: "2026-12-07", source: "TIINGO_24X5" }, over);
const REF = { price: 130.87, date: "2026-12-07" };
const antwort = (items) => ({ ok: true, json: async () => ({ schemaVersion: "vu-extended-quote-1.0.0", items }) });
function uhrwerk() { const q = []; return { q, setTimeout: (fn, ms) => { q.push(fn); return q.length; }, clearTimeout: () => {} }; }
const takt = () => new Promise((r) => setImmediate(r));

test("XC-1 Anzeige: Etikett, Veraenderung zum Schluss, Uhrzeit New York, Frische", () => {
  const v = XQ.view(item(), { phase: "OVERNIGHT" }, REF, NACHT);
  assert.equal(v.label, "Nachthandel");
  assert.equal(v.timeNy, "21:04");
  assert.equal(Math.round(v.changePct * 100) / 100, 1.93);
  assert.equal(v.fresh, true);
  assert.equal(XQ.view(item(), { phase: "OVERNIGHT" }, REF, NACHT + 20 * 60000).fresh, false);
});

test("XC-2 Ein Stand aus der Hauptsitzung ist der Schluss und wird nicht als Nacht-/Nachboersenkurs gezeigt", () => {
  assert.equal(XQ.view(item({ phase: "REGULAR" }), { phase: "OVERNIGHT" }, 130, NACHT), null);
  const nb = XQ.view(item({ phase: "AFTER_HOURS", at: "2026-12-08T00:58:00.000Z" }), { phase: "OVERNIGHT" }, 130, NACHT);
  assert.equal(nb.label, "Nachbörslich");
  assert.equal(XQ.view(item(), { phase: "REGULAR" }, 130, MITTAG), null);
});

test("XC-3 watch: fragt nur ausserhalb der Hauptsitzung, endet mit dem Knoten", async () => {
  const urls = [], t = uhrwerk(); let gesehen = null, alive = true;
  const stop = XQ.watch("nvda", (v) => { gesehen = v; }, { calendar, timers: t, now: () => NACHT, reference: () => REF,
    isAlive: () => alive, fetchImpl: async (u) => { urls.push(u); return antwort([item()]); } });
  assert.equal(urls.length, 0, "erster Takt erst nach dem laufenden Aufbau");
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
  t2.q.shift()(); await takt();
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

test("XC-5 Knoten, der erst nach dem Aufruf eingehaengt wird, bekommt den Kurs (Discover-Kopf)", async () => {
  const urls = [], t = uhrwerk(); let verbunden = false, gesehen = null;
  XQ.watch("NVDA", (v) => { gesehen = v; }, { calendar, timers: t, now: () => NACHT, reference: () => REF,
    isAlive: () => verbunden, fetchImpl: async (u) => { urls.push(u); return antwort([item()]); } });
  verbunden = true;              // der Aufrufer haengt den Kopf nach dem Aufruf ein
  t.q.shift()(); await takt(); await takt(); await takt();
  assert.equal(urls.length, 1);
  assert.equal(gesehen.label, "Nachthandel");
});

test("XC-6 Prozent nur gegen den Schluss der passenden Sitzung", () => {
  // Nachthandel: Bezug ist der vom Anbieter genannte Vortag; eine aeltere Reihe ergibt keine Prozentangabe
  assert.equal(XQ.view(item(), { phase: "OVERNIGHT" }, { price: 129, date: "2026-12-04" }, NACHT).changePct, null);
  assert.equal(XQ.view(item(), { phase: "OVERNIGHT" }, 130.87, NACHT).changePct, null, "blosse Zahl ohne Datum gilt nicht");
  // Nachboerse 08.12. 16:30 ET: Bezug ist der Schluss vom 08.12., nicht der vom 07.12.
  const nb = item({ phase: "AFTER_HOURS", at: "2026-12-08T21:30:00.000Z", prevDate: "2026-12-07" });
  const spaet = Date.UTC(2026, 11, 8, 21, 31, 0);
  assert.equal(XQ.view(nb, { phase: "AFTER_HOURS" }, { price: 130.87, date: "2026-12-07" }, spaet).changePct, null);
  assert.ok(Math.abs(XQ.view(nb, { phase: "AFTER_HOURS" }, { price: 132, date: "2026-12-08" }, spaet).changePct - (133.4 / 132 - 1) * 100) < 1e-9);
});

test("XC-7 Uhrzeit in deutscher Zeit mit MEZ/MESZ (Owner 10.12.2026); Handelstag bleibt New York", () => {
  assert.deepEqual(XQ.berlinTime("2026-12-10T02:01:00.000Z"), { time: "03:01", zone: "MEZ", text: "03:01 Uhr MEZ" });
  assert.deepEqual(XQ.berlinTime("2026-07-10T20:30:00.000Z"), { time: "22:30", zone: "MESZ", text: "22:30 Uhr MESZ" });
  assert.equal(XQ.berlinTime("kein Datum"), null);
  const v = XQ.view(item(), { phase: "OVERNIGHT" }, REF, NACHT, calendar);
  assert.equal(v.timeDe, "03:04 Uhr MEZ");
  assert.equal(v.timeNy, "21:04", "New-York-Zeit bleibt fuer Bestandsanzeigen");
});

test("XC-8 Discover-Kopf und Aktienseite: dieselbe Box Vorbörse/Nachbörse unter dem Kurs (Variante G, 12.12.2026), keine eigene Zeile mehr", async () => {
  const { readFileSync } = await import("node:fs");
  const detail = readFileSync(new URL("../../discover/ui/detail.js", import.meta.url), "utf8");
  assert.match(detail, /DC\.headBox\(\{ symbol: state\.detail\.symbol, after: preis, head: kopf/);
  assert.doesNotMatch(detail, /XQ\.watch\(/, "keine beschriftete Zeile außerhalb der Hauptsitzung im Chart-Kopf");
});

test("XC-9 Verlauf ausserhalb der Hauptsitzung: Abschnitte, Bezug nur zum passenden Schluss, deutsche Uhrzeit", () => {
  const d = { schemaVersion: "vu-extended-bars-1.0.0", usage: "DISPLAY_ONLY", symbol: "NVDA", afterSession: "2026-12-09", points: [
    ["2026-12-09T21:05:00.000Z", 132.9, "AFTER_HOURS"], ["2026-12-10T01:05:00.000Z", 131.5, "OVERNIGHT"],
    ["2026-12-10T02:00:00.000Z", 131.9, "OVERNIGHT"], ["2026-12-10T10:40:00.000Z", 133.31, "PRE_MARKET"],
    ["2026-12-10T10:45:00.000Z", 133.0, "REGULAR"]] };
  const v = XQ.barsView(d, { price: 132.82, date: "2026-12-09" });
  assert.equal(v.points.length, 4, "kein Hauptsitzungspunkt");
  assert.deepEqual(v.segments.map((s) => [s.label, s.index]), [["Nachbörslich", 0], ["Nachthandel", 1], ["Vorbörslich", 3]]);
  assert.equal(v.last, 133.31); assert.equal(v.base, 132.82);
  assert.ok(Math.abs(v.changePct - 0.3689) < 0.001);
  assert.equal(v.fromDe, "22:05"); assert.equal(v.toDe, "11:40 Uhr MEZ");
  assert.equal(XQ.barsView(d, { price: 130, date: "2026-12-08" }).changePct, null, "falscher Schluss: keine Prozentangabe");
  assert.equal(XQ.barsView(Object.assign({}, d, { usage: "ANALYTICS" }), null), null, "nur Anzeige-Antworten");
});

test("XC-10 Gemeinsamer Teil: Kopf, Abschnitte, gestrichelte Linie, Hinweis nur Anzeige", () => {
  const d = { schemaVersion: "vu-extended-bars-1.0.0", usage: "DISPLAY_ONLY", symbol: "NVDA", afterSession: "2026-12-09", points: [
    ["2026-12-09T21:05:00.000Z", 132.9, "AFTER_HOURS"], ["2026-12-10T01:05:00.000Z", 131.5, "OVERNIGHT"], ["2026-12-10T10:40:00.000Z", 133.31, "PRE_MARKET"]] };
  const html = XQ.partHtml(XQ.barsView(d, { price: 132.82, date: "2026-12-09" }), 400, "USD");
  for (const s of ["Vor-/Nachbörse, Nachthandel", "133,31 $", "+0,37 %", "22:05–11:40 Uhr MEZ", "Nachbörslich", "Nachthandel", "Vorbörslich", "vu-ext-line", "nur zur Anzeige"]) assert.ok(html.includes(s), s);
  assert.equal(typeof XQ.mountPart, "function");
});

test("XC-11 Jede 1T-Ansicht: gemeinsamer 1-Tages-Chart „Variante G“ (Owner 12.12.2026), kein Kasten Vor-/Nachbörse mehr unter dem Chart", async () => {
  const { readFileSync } = await import("node:fs");
  const r = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
  /* Aktienseite/Vorschau, Discover, Quant/Technical und Supertrader zeichnen 1T mit assets/vu-day-chart.js. */
  assert.match(r("assets/vu-stock-sheet.js"), /DC\.mount\(el, \{ symbol: ticker/);
  assert.match(r("discover/ui/detail.js"), /DC\.mount\(rahmen, \{ symbol: state\.detail\.symbol/);
  assert.match(r("quant/app/chart.js"), /DC\.mount\(st\.dayHolder, \{ symbol: o\.ticker/);
  assert.match(r("supertrader/assets/supertrader.js"), /window\.VUDayChart\.mount\(el, \{ symbol: sym/);
  for (const f of ["assets/vu-stock-sheet.js", "discover/ui/detail.js", "supertrader/assets/supertrader.js"]) assert.doesNotMatch(r(f), /XQ\.mountPart\(/, f);
  /* Rückfall ohne Baustein: der bisherige Tagesverlauf in deutscher Zeit. */
  assert.match(r("assets/vu-stock-sheet.js"), /CS\.berlinSession\(snap\)/);
  assert.match(r("discover/ui/detail.js"), /CSt\.berlinSession\(snap\)/);
  assert.match(r("discover/ui/microchart.js"), /function anzeigeUhr\(snap\)/);
  assert.match(r("discover/ui/cards.js"), /function etikettZeit\(text, snap\)/);
  assert.match(r("supertrader/assets/supertrader.js"), /CS\.berlinSession\(\{ sessionDate: snap\.sessionDate/);
  assert.match(r("discover/ui/detail.js"), /svgNode\.__punkte\.forEach\(function \(q, i\) \{ q\.time = String\(nyPunkte\[i\]\[0\]\)\.slice\(0, 5\); \}\)/);
});
