/* Markt auf einen Blick (/markt/): Bezugszeitpunkt, Phasen, fehlende Werte. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("../../../markt/markt.js");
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

test("Jede Zeile hat dieselbe Leiste; grau nur, wo es keine Werte gibt, und dann mit Grund", () => {
  for (const m of L.ROWS) assert.deepEqual(L.ranges(m).map((r) => r.id), ["1T", "1W", "1M", "1J", "3J", "5J", "10J"], m.name);
  const aus = L.ROWS.filter((m) => L.ranges(m).some((r) => r.off));
  assert.ok(aus.every((m) => m.rate || m.de || m.idx === "de40"));
  assert.ok(aus.every((m) => L.ranges(m).every((r) => !r.off || r.off.length > 20)));
  const z = (name) => L.ranges(L.ROWS.find((r) => r.name === name)).map((r) => r.src).join(" ");
  assert.equal(z("US-Tech 100"), "hl hl hl hl %QQQ %QQQ %QQQ");
  assert.equal(z("Nikkei 225"), "hl hl hl N225 N225 N225 N225");
  assert.equal(z("Dow Jones"), "%DIA %DIA %DIA %DIA %DIA %DIA %DIA");
  assert.equal(z("USA 10 Jahre"), Array(7).fill("US10Y").join(" "));
});

test("Ein Fonds oder fremder Vergleichswert steht nie ohne Prozentzeichen in den Quellen", () => {
  for (const m of L.ROWS) for (const r of L.ranges(m)) if (/QQQ|SPY|DIA|GLD|SLV|BRENT|DE0005933931/.test(r.src)) assert.ok(r.pct, m.name + " " + r.id);
});

const TAG = 864e5, reihe = (von, bis, step = 1) => { const o = []; for (let t = at(von); t <= at(bis); t += step * TAG) o.push([t, 100 + o.length]); return o; };
test("Zuschnitt: vom letzten Punkt zurück, nie kürzer als beschriftet, lange Verläufe ausgedünnt", () => {
  const p = reihe("1949-05-16T00:00:00Z", "2026-12-30T00:00:00Z");
  const start = (id) => new Date(L.cut(p, id)[0][0]).toISOString().slice(0, 10);
  assert.deepEqual(["1W", "1M", "1J", "3J", "5J", "10J"].map(start), ["2026-12-23", "2026-11-30", "2025-12-30", "2023-12-30", "2021-12-30", "2016-12-30"]);
  assert.ok(L.cut(p, "10J").length < 800); assert.equal(L.cut(p, "10J").at(-1)[0], p.at(-1)[0]);
  assert.deepEqual(L.cut(reihe("2022-01-25T00:00:00Z", "2026-12-30T00:00:00Z"), "5J"), []);
  assert.deepEqual(L.cut([[1, 0], [2, 0], [3, 5]], "1W"), []); assert.deepEqual(L.cut(null, "1J"), []);
  const minus = p.map((x) => [x[0], -0.3]);
  assert.ok(L.cut(minus, "10J", true).length > 100, "negative Rendite"); assert.deepEqual(L.cut(minus, "10J"), []);
  assert.deepEqual(L.toPercent([[1, 200], [2, 220]]).map((x) => +x[1].toFixed(6)), [0, 10]);
  assert.equal(L.toPercent([[1, 200]], 250)[0][1].toFixed(0), "-20");
});

test("Dateien: Tagesreihe, Fondsarchiv und ETF-Welt; Tagesverlauf in echter Uhrzeit", () => {
  assert.deepEqual(L.readSeries({ points: [["2026-12-30", 5.07]] }), [[at("2026-12-30T00:00:00Z"), 5.07]]);
  const f = { price: { weekly: { t0: "2026-12-18", dt: [0, 7], v: [10, 11] }, daily: { t0: "2026-12-22", dt: [0, 1], v: [1, 2] } } };
  assert.equal(L.readSeries(f, "GLD", "5J")[1][0], at("2026-12-25T00:00:00Z")); assert.equal(L.readSeries(f, "GLD", "1J")[1][1], 2);
  assert.deepEqual(L.readSeries({ X: { serie: { von: "2026-12-01", bis: "2026-12-15", w: [1, 2, 3] } } }, "X").map((x) => iso(x[0]).slice(0, 10)), ["2026-12-01", "2026-12-08", "2026-12-15"]);
  assert.deepEqual(L.readSeries({}, "X"), []);
  assert.equal(iso(L.sessionPoints({ sessionOpen: "2026-12-28T14:30:00.000Z", sessionOpenLocal: "09:30", points: [["15:55", 141.87]] })[0][0]), "2026-12-28T20:55");
});

test("Aktualität: live nur bis 5 Minuten, sonst steht Tag oder Zeit dabei", () => {
  const now = at("2026-12-31T17:45:10Z"), f = (m, x) => L.freshness(m, x, now);
  assert.deepEqual(f({ coin: "BTC" }, { at: "2026-12-31T17:45:02Z" }), { kind: "LIVE", short: "", long: "Live · 31.12.2026, 18:45:02 Uhr" });
  assert.equal(f({ stock: "KO" }, { at: "2026-12-31T17:20:00Z" }).short, "Stand 31.12., 18:20");
  assert.equal(f({ idx: "de40" }, { date: "2026-12-31", fetchedAt: "2026-12-31T17:44:00Z" }).long, "Verzögert · abgerufen 31.12.2026, 18:44 Uhr");
  assert.equal(f({ idx: "de40" }, { date: "2026-12-30" }).short, "Stand 30.12.");
  assert.equal(f({ rate: "2Y" }, { date: "2026-12-30" }).long, "Tageswert vom 30.12.2026");
  assert.equal(f({ coin: "BTC" }, null).kind, "NONE");
});

test("DAX-Fonds liegt in derselben Ablage, die die ETF-Welt benutzt", () => {
  assert.match(readFileSync(new URL("../../../vorsorge/ui/etfwelt.js", import.meta.url), "utf8"), /SHARDS = 128;/);
  assert.equal(L.seriesUrl("DE0005933931"), "/vorsorge/data/ucits/d/100.json");
  assert.equal(L.seriesUrl("QQQ"), "/quant/data/market/multi-asset/series/QQQ.json");
});

test("Der Browser fragt nur eigene Adressen, keinen fremden Anbieter", () => {
  const src = readFileSync(new URL("../../../markt/markt.js", import.meta.url), "utf8");
  assert.deepEqual([...new Set(src.match(/https?:\/\/[^'"\s/)]+/g))], ["https://live.visionuniverse.de"]);
});

test("Seite: öffentlich, ohne Quellentext am Ende (Owner 01.01.2027); die Quelle steht je Markt in der Ansicht und gesammelt unter /infos/", () => {
  const html = readFileSync(new URL("../../../markt/index.html", import.meta.url), "utf8");
  assert.ok(!/noindex|Interne Vorschau|Veränderung seit dem letzten Handelsschluss\./.test(html)); assert.match(html, /id="ml-d-src"/);
  assert.match(readFileSync(new URL("../../../infos/index.html", import.meta.url), "utf8"), /Markt auf einen Blick.*Hyperliquid, keine offiziellen Börsenkurse/s);
});
