/* Neuemission ab dem ersten Handelstag (Owner 15.12.2026, ANT: "nur 1 Tageskurs").
   Unter 30 Schlusskursen gibt es discover-series noch nicht; die veroeffentlichte Kurzreihe
   discover-series-kurz traegt die Tageskurse. Aktienseite, Core-Client und Diagnose lesen sie,
   und der Live-Umfang (Intraday waehrend der Sitzung) nimmt Neuemissionen auf. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ROOT = new URL("../../", import.meta.url).pathname;

const KURZ = { status: "CALCULATED", short: true, from: "2026-11-19", to: "2026-11-21", asOf: "2026-11-21", grain: "daily",
  points: [["2026-11-19", 97.17], ["2026-11-20", 88.91], ["2026-11-21", 87.64]] };

function mitFetch(files, fn) {
  const alt = globalThis.fetch;
  const abrufe = [];
  globalThis.fetch = async (p) => { abrufe.push(p); return p in files ? { ok: true, json: async () => files[p] } : { ok: false, json: async () => null }; };
  return Promise.resolve(fn(abrufe)).finally(() => { globalThis.fetch = alt; });
}

test("Aktienseite: ohne discover-series zeigt der Chart alle Tageskurse der Kurzreihe (1W/1M/Max)", async () => {
  require(ROOT + "core/identity.js");
  const S = require(ROOT + "assets/vu-stock-sheet.js");
  await mitFetch({ "/quant/data/market/discover-series-kurz/ref_NEU.json": KURZ }, async (abrufe) => {
    const d = await S.data.loadSeries("NEU");
    assert.deepEqual(d, KURZ.points, "alle Schlusskurse ab dem ersten Handelstag, nicht nur der letzte");
    assert.ok(abrufe.includes("/quant/data/market/discover-series/ref_NEU.json"), "erst die volle Reihe");
    const lang = await S.data.loadSeries("NEU", true);
    assert.deepEqual(lang, [], "Wochenreihe faellt nicht auf die Kurzreihe (Chart ergaenzt die Tagespunkte selbst)");
  });
});

test("Aktienseite: volle Reihe hat Vorrang, keine Kurzreihe ohne short-Kennung", async () => {
  require(ROOT + "core/identity.js");
  const S = require(ROOT + "assets/vu-stock-sheet.js");
  const VOLL = Object.assign({}, KURZ, { short: undefined, points: KURZ.points.concat([["2026-11-24", 81.91]]) });
  await mitFetch({ "/quant/data/market/discover-series/ref_VOL.json": VOLL, "/quant/data/market/discover-series-kurz/ref_VOL.json": KURZ }, async () => {
    assert.equal((await S.data.loadSeries("VOL")).length, 4);
  });
  await mitFetch({ "/quant/data/market/discover-series-kurz/ref_ALT.json": Object.assign({}, KURZ, { short: false }) }, async () => {
    assert.deepEqual(await S.data.loadSeries("ALT"), []);
  });
});

test("Core-Client: Tagesreihe einer Neuemission kommt aus der Kurzreihe", async () => {
  const C = require(ROOT + "core/client.js");
  const files = { "/quant/data/market/discover-series-kurz/ref_NEU.json": KURZ };
  const client = C.create({ load: async (p) => { if (!(p in files)) throw new Error("fehlt " + p); return files[p]; } });
  const r = await client.getPriceSeries("NEU");
  assert.equal(r.state, "AVAILABLE");
  assert.equal(r.source, "/quant/data/market/discover-series-kurz/ref_NEU.json");
  assert.equal(r.data.points.length, 3);
});

test("Diagnose: Neuemission mit Kurzreihe ist kein Kursausfall", async () => {
  const D = require(ROOT + "core/diagnose.js");
  const files = {
    "/quant/data/universe/instruments/NE.json": { instruments: [{ symbol: "NEU", instrumentId: "vu_n", active: true, exchange: "NASDAQ" }] },
    "/discover/data/stock-index/US_REAL.json": { symbols: ["NEU"] },
    "/quant/data/market/discover-series-kurz/ref_NEU.json": KURZ,
    "/discover/data/stocks/US_REAL/NEU.json": { asOf: "2026-11-21", price: { value: 87.64 } }
  };
  const d = await D.diagnose("NEU", { load: async (p) => { if (!(p in files)) throw new Error("fehlt " + p); return files[p]; } });
  const eod = d.steps.find((s) => s.id === "eod"), long = d.steps.find((s) => s.id === "long");
  assert.equal(eod.status, "OK", eod.detail);
  assert.match(eod.detail, /Kurzreihe 3 Schlusskurse seit 2026-11-19/);
  assert.equal(long.status, "SKIPPED");
});

test("Live-Umfang: build-discover-data nimmt die Kurzhistorie-Titel in live-scope auf", () => {
  const src = readFileSync(ROOT + "scripts/discover/build-discover-data.mjs", "utf8");
  const live = src.indexOf("write(`live-scope/");
  const kurz = src.indexOf("const kurzSeiten = ");
  assert.ok(kurz > 0 && live > kurz, "Kurzhistorie-Seiten werden vor dem Live-Umfang bestimmt");
  assert.match(src.slice(kurz, live), /kurzSeiten\.forEach\(\(k\) => live\.add\(k\.stock\.symbol\)\)/);
});

test("ausgelieferter Live-Umfang enthaelt jede Kurzhistorie-Seite des Stock-Index", () => {
  const live = JSON.parse(readFileSync(ROOT + "discover/data/live-scope/US_REAL.json", "utf8"));
  const idx = JSON.parse(readFileSync(ROOT + "discover/data/stock-index/US_REAL.json", "utf8"));
  for (const s of idx.kurzhistorie || []) assert.ok(live.symbols.includes(s), s + " fehlt im Live-Umfang");
});
