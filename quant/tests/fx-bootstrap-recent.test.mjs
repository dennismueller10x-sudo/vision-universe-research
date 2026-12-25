/* Kurze Startreihe (Ladezeit 11.12.2026): boot({recent:true}) laedt zuerst <pair>.recent.json, die ganze Reihe nach dem load-Ereignis
   im Leerlauf; danach vu-fx-ready mit history. Wer die ganze braucht (ensureCurrency oder ein zweites boot() ohne recent, z. B. Charts), wartet auf sie.
   Ohne recent oder ohne kurze Reihe im Verzeichnis: unveraendert die ganze Reihe. Erzeuger: scripts/market/lib/fx-recent.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { recentSeries, recentFrom, RECENT_DAYS } from "../../scripts/market/lib/fx-recent.mjs";

const ROOT = new URL("../../", import.meta.url);
const SCRIPTS = ["fx-provider-registry", "fx-rates", "fx-freshness", "currency-registry", "currency-class",
  "currency-engine", "money-format", "currency-preference", "currency-contract", "bootstrap"];
const voll = JSON.parse(readFileSync(new URL("./fixtures/fx-bootstrap/EURUSD.json", import.meta.url)));
const license = JSON.parse(readFileSync(new URL("quant/config/fx-license.json", ROOT)));
const { kopf, points } = (() => { const { points, ...kopf } = voll; return recentSeries(kopf, points, "EURUSD.json"); })();
const kurz = { ...kopf, points };
const BASE = "/quant/data/market/fx/ecb/";

function context(files) {
  const calls = [], events = [], timers = [];
  const mem = { m: {}, getItem(k) { return this.m[k] || null; }, setItem(k, v) { this.m[k] = String(v); } };
  const ctx = { console, localStorage: mem, calls, events, timers,
    fetch(url) { calls.push(url); const f = files[url]; return f ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(f) }) : Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error("404")) }); },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    document: { readyState: "complete", dispatchEvent(e) { events.push(e); } } };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const n of SCRIPTS) vm.runInContext(readFileSync(new URL("quant/engines/fx/" + n + ".js", ROOT), "utf8"), ctx, { filename: n + ".js" });
  return ctx;
}
const index = (mitKurz) => ({ schema: "vu-fx-series-index-1.0.0", pairs: [{ base: "EUR", quote: "USD", file: "EURUSD.json",
  ...(mitKurz ? { recent: { file: "EURUSD.recent.json", days: RECENT_DAYS, first: kurz.first } } : {}) }] });
const flush = async (ctx) => { for (let i = 0; i < 6; i++) { while (ctx.timers.length) ctx.timers.shift()(); await new Promise((r) => setImmediate(r)); } };

test("FXR-1 · Erzeuger: die kurze Reihe sind genau die letzten 731 Kalendertage, Kopf mit Fenster und Verweis auf die ganze", () => {
  const ab = recentFrom(voll.last);
  assert.equal(kurz.window.from, ab);
  assert.equal(kurz.window.full, "EURUSD.json");
  assert.deepEqual(kurz.points, voll.points.filter((p) => p[0] >= ab));
  assert.equal(kurz.observations, kurz.points.length);
  assert.equal(kurz.last, voll.last);
  assert.ok(kurz.points.length < voll.points.length);
});

test("FXR-2 · boot({recent:true}): erst die kurze Reihe, ready; die ganze im Leerlauf nach, dann vu-fx-ready mit history", async () => {
  const ctx = context({ [BASE + "index.json"]: index(true), [BASE + "EURUSD.recent.json"]: kurz, [BASE + "EURUSD.json"]: voll });
  const layer = await ctx.VUFx.Bootstrap.boot({ license, defaultCurrency: "EUR", storage: ctx.localStorage, recent: true });
  assert.deepEqual(ctx.calls.filter((u) => /EURUSD/.test(u)), [BASE + "EURUSD.recent.json"], "beim Start nur die kurze");
  assert.equal(ctx.events.filter((e) => e.type === "vu-fx-ready").length, 1);
  const alt = voll.points.find((p) => p[0] < kurz.window.from)[0];
  assert.equal(layer.series([[alt, 100], [voll.last, 100]], "USD").points.length < 2, true, "vor dem Fenster noch kein Kurs");
  await flush(ctx);
  assert.deepEqual(ctx.calls.filter((u) => /EURUSD/.test(u)), [BASE + "EURUSD.recent.json", BASE + "EURUSD.json"]);
  const zweite = ctx.events.filter((e) => e.type === "vu-fx-ready");
  assert.equal(zweite.length, 2); assert.equal(zweite[1].detail.history, true);
  assert.equal(layer.series([[alt, 100], [voll.last, 100]], "USD").points.length, 2, "danach mit ganzer Historie");
});

test("FXR-3 · ensureCurrency ohne recent, solange nur die kurze da ist: wartet auf die ganze Reihe (Charts)", async () => {
  const ctx = context({ [BASE + "index.json"]: index(true), [BASE + "EURUSD.recent.json"]: kurz, [BASE + "EURUSD.json"]: voll });
  await ctx.VUFx.Bootstrap.boot({ license, storage: ctx.localStorage, recent: true });
  await ctx.VUFx.Bootstrap.ensureCurrency("USD");
  assert.ok(ctx.calls.includes(BASE + "EURUSD.json"));
});

test("FXR-4 · ohne recent oder ohne kurze Reihe (Verzeichnis alt, Datei fehlt): unveraendert die ganze Reihe, kein zweites ready", async () => {
  for (const [opts, files] of [[{}, { [BASE + "index.json"]: index(true), [BASE + "EURUSD.json"]: voll }],
                               [{ recent: true }, { [BASE + "index.json"]: index(false), [BASE + "EURUSD.json"]: voll }],
                               [{ recent: true }, { [BASE + "index.json"]: index(true), [BASE + "EURUSD.json"]: voll }]]) {
    const ctx = context(files);
    await ctx.VUFx.Bootstrap.boot({ license, storage: ctx.localStorage, ...opts });
    await flush(ctx);
    assert.ok(ctx.calls.includes(BASE + "EURUSD.json"), "ganze Reihe");
    assert.equal(ctx.events.filter((e) => e.type === "vu-fx-ready").length, 1);
  }
});

test("FXR-5 · zweites boot() ohne recent (Charts, core/chart-standard.js#ensureDisplay) nach boot({recent:true}): wartet auf die ganze Reihe; mit recent sofort", async () => {
  const ctx = context({ [BASE + "index.json"]: index(true), [BASE + "EURUSD.recent.json"]: kurz, [BASE + "EURUSD.json"]: voll });
  const erst = ctx.VUFx.Bootstrap.boot({ license, storage: ctx.localStorage, recent: true });
  const chart = ctx.VUFx.Bootstrap.boot({ license, storage: ctx.localStorage });
  const layer = await chart;
  assert.equal(layer, await erst);
  assert.ok(ctx.calls.includes(BASE + "EURUSD.json"), "Chart-Boot laedt die ganze");
  const alt = voll.points.find((p) => p[0] < kurz.window.from)[0];
  assert.equal(layer.series([[alt, 100], [voll.last, 100]], "USD").points.length, 2, "Chart sieht die ganze Historie");
  const ctx2 = context({ [BASE + "index.json"]: index(true), [BASE + "EURUSD.json"]: voll });
  const l2 = await ctx2.VUFx.Bootstrap.boot({ license, storage: ctx2.localStorage });
  assert.equal(await ctx2.VUFx.Bootstrap.boot({ license, storage: ctx2.localStorage }), l2, "ohne recent-Boot: wie bisher");
});
