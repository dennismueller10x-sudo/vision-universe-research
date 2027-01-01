/* GET /markets und /markets/bars (Seite „Markt auf einen Blick“, worker/src/markets.mjs). */
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { installiereLaufzeit } from "./harness.mjs";
installiereLaufzeit();
const M = await import("../src/markets.mjs");
const DI = Date.UTC(2026, 11, 29, 14, 0), KEY = "geheim123";
const UST = 'Date,"2 Yr","10 Yr","30 Yr"\n12/28/2026,4.85,5.04,5.44\n12/24/2026,4.85,5.04,5.43\n';
const BUBA = "A;TIME_PERIOD;OBS_VALUE\nx;2026-12-28;3.36\nx;2026-12-29;3.40\nx;2026-12-30;\n";
const IDX = { de40: { benchmark: "de40", price: "26,571.10", percentage_day: "0.44%", percentage_year: "8.1%", date: "2026-12-29" }, us30: { benchmark: "us30", price: "50446", percentage_day: "-0.07%", date: "2026-12-29" } };

/* Die Laufzeit aus Pappe ersetzt Response; Response.json gibt es dort nicht. */
const J = (o) => new Response(JSON.stringify(o));
let alt, aufrufe, aus, jetzt, speicher;
const ablage = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, w) => { m.set(k, w); } }; };
/* Das eine Durable Object: derselbe Speicher, egal welches Rechenzentrum fragt. */
const objekt = (env) => ({ idFromName: (n) => { assert.equal(n, M.MARKT_OBJEKT); return n; }, get: () => ({ fetch: async (r) => { assert.equal(new URL(r.url).pathname, M.TAKT_PFAD); return J(await M.indexTakt(speicher, env)); } }) });
beforeEach(() => {
  alt = globalThis.caches; const m = new Map(); aufrufe = []; aus = null; jetzt = DI; speicher = ablage();
  globalThis.caches = { default: { match: async (k) => (m.has(k.url) ? new Response(m.get(k.url)) : undefined), put: async (k, r) => { m.set(k.url, await r.text()); } } };
});
afterEach(() => { globalThis.caches = alt; });
async function quelle(url, init) {
  aufrufe.push(url);
  if (aus && url.includes(aus)) return new Response("nein " + KEY, { status: 429 });
  if (url.includes("treasury.gov")) return new Response(url.includes("/2027/") ? 'Date,"2 Yr","10 Yr","30 Yr"\n01/04/2027,4.90,5.10,5.50\n' : UST);
  if (url.includes("bundesbank")) return new Response(BUBA);
  if (url.includes("marketstack")) return J({ data: [IDX[new URL(url).searchParams.get("index")]] });
  if (url.includes("tiingo.com")) { assert.equal(init.headers.Authorization, "Token " + KEY); return J([{ date: "2026-12-20T10:00:00Z", close: 1 }, { date: "2026-12-29T10:00:00Z", close: 133.5 }, { date: "2026-12-29T11:00:00Z", close: null }, { date: "2026-12-29T20:00:00Z", close: 9 }]); }
  const b = JSON.parse(init.body);
  if (b.type === "candleSnapshot") return J([{ t: 1, c: "10" }, { t: 2, c: null }, { t: 3, c: "11" }]);
  return J(b.dex ? [{ universe: [{ name: "xyz:SP500" }, { name: "xyz:GOLD", isDelisted: true }, { name: "xyz:TSLA" }] }, [{ markPx: "7400" }, { markPx: "1" }, { markPx: "2" }]] : [{ universe: [{ name: "BTC" }] }, [{ markPx: "48000" }]]);
}
const frage = async (pfad, env) => {
  const url = "https://live.visionuniverse.de" + pfad, h = pfad.startsWith("/markets/bars") ? M.handleMarketBars : M.handleMarkets;
  const e = Object.assign({ MARKETSTACK_API_KEY: KEY, __fetch: quelle, __now: () => jetzt }, env); e.VU_LIVE = objekt(e);
  const r = await h(new Request(url), e, {}, (d, status) => new Response(JSON.stringify(d), { status }));
  const text = await r.text(); assert.ok(!text.includes(KEY), "Schlüssel in der Antwort"); return { status: r.status, d: JSON.parse(text) };
};

test("MK-1 ein Abruf liefert Märkte, DAX, Dow und Renditen; nur Märkte der Liste, keine eingestellten", async () => {
  const { status, d } = await frage("/markets");
  assert.equal(status, 200); assert.equal(d.schemaVersion, "vu-markets-1.0.0");
  assert.deepEqual(d.coins, { BTC: 48000, "xyz:SP500": 7400 });
  assert.equal(d.indices.de40.price, 26571.1); assert.equal(d.indices.de40.day, 0.44); assert.equal(d.indices.us30.day, -0.07); assert.equal(d.indices.de40.delayed, true);
  assert.deepEqual(d.yields["30Y"], { value: 5.44, prev: 5.43, date: "2026-12-28", line: [5.43, 5.44] });
  assert.deepEqual(d.yields.DE10Y, { value: 3.4, prev: 3.36, date: "2026-12-29", line: [3.36, 3.4] });
  assert.deepEqual(d.sourceErrors, []);
});

test("MK-2 Marketstack: weltweit ein Takt, 2 Minuten nur zur eigenen Börsenzeit, sonst 3 Stunden", async () => {
  const n = (x = "marketstack") => aufrufe.filter((u) => u.includes(x)).length;
  await frage("/markets"); await frage("/markets"); assert.equal(n(), 2);
  /* zweites Rechenzentrum: leerer Zwischenspeicher, kein weiterer Abruf */
  const store = globalThis.caches; globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  await Promise.all([frage("/markets"), frage("/markets")]); assert.equal(n(), 2); globalThis.caches = store;
  jetzt += 130000; const { d } = await frage("/markets"); assert.equal(n("index=de40"), 2); assert.equal(n("index=us30"), 1, "Dow: 9:02 Uhr New York, noch zu");
  assert.equal(d.indices.de40.fetchedAt, new Date(jetzt).toISOString());
  const M2 = 120000, H3 = 3 * 3600000, t = (h, m = 0, tag = 29) => Date.UTC(2026, 11, tag, h, m);
  for (const [name, ms, soll] of [["de40", t(8), M2], ["de40", t(7, 59), H3], ["de40", t(17, 14), M2], ["de40", t(17, 15), H3], ["us30", t(14, 30), M2], ["us30", t(14, 29), H3], ["us30", t(21, 44), M2], ["us30", t(21, 45), H3], ["de40", t(10, 0, 27), H3], ["us30", t(16, 0, 27), H3]]) assert.equal(M.indexTtl(ms, name), soll, name + new Date(ms).toISOString());
});

test("MK-9 Marketstack fällt aus: letzter Stand mit alter Zeit, neuer Versuch erst nach 5 Minuten, nach 4 Tagen leer", async () => {
  jetzt = Date.UTC(2026, 11, 29, 16, 0); const erst = (await frage("/markets")).d, n = () => aufrufe.filter((u) => u.includes("marketstack")).length;
  aus = "marketstack"; jetzt += 180000; let { d } = await frage("/markets");
  assert.equal(d.indices.us30.fetchedAt, erst.indices.us30.fetchedAt); assert.match(d.sourceErrors.join(), /MARKETSTACK_US30:HTTP 429/);
  const v = n(); jetzt += 200000; await frage("/markets"); assert.equal(n(), v); jetzt += 120000; await frage("/markets"); assert.equal(n(), v + 2);
  jetzt += 4 * 864e5; assert.deepEqual((await frage("/markets")).d.indices, {});
});

test("MK-3 Ausfall: letzter Stand mit alter Zeit, höchstens ein neuer Versuch je Minute, danach fehlt der Wert", async () => {
  const erst = (await frage("/markets")).d; aus = "hyperliquid"; jetzt += 60000;
  let { d } = await frage("/markets");
  assert.equal(d.coins["xyz:SP500"], 7400); assert.equal(d.coinsAt, erst.coinsAt); assert.match(d.sourceErrors.join(), /HYPERLIQUID_XYZ:HTTP 429/);
  const n = aufrufe.length; jetzt += 20000; await frage("/markets"); assert.equal(aufrufe.length, n);
  jetzt += 20 * 60000; ({ d } = await frage("/markets")); assert.deepEqual(d.coins, {}); assert.equal(d.coinsAt, null);
});

test("MK-4 ohne Schlüssel oder mit fremdem Index fehlen DAX und Dow, der Rest bleibt", async () => {
  const { d } = await frage("/markets", { MARKETSTACK_API_KEY: "" });
  assert.deepEqual(d.indices, {}); assert.equal(d.coins.BTC, 48000); assert.ok(!aufrufe.some((u) => u.includes("marketstack")));
  assert.equal(M.indexInfo({ benchmark: "us30", price: "1", date: "2026-12-29" }, "de40"), null);
  assert.equal(M.indexInfo({ error: { code: "x" } }, "de40"), null);
});

test("MK-5 Jahreswechsel: Veränderung der US-Renditen gegen den letzten Tag des Vorjahres", async () => {
  jetzt = Date.UTC(2027, 0, 5, 14, 0);
  const { d } = await frage("/markets"); assert.deepEqual(d.yields["10Y"], { value: 5.1, prev: 5.04, date: "2027-01-04", line: [5.04, 5.04, 5.1] });
});

test("MK-6 Verlauf: nur Märkte und Zeiträume der Liste, leere Kerzen fallen weg", async () => {
  const { d } = await frage("/markets/bars?coin=xyz:SP500&range=T"); assert.deepEqual(d.points, [[1, 10], [3, 11]]);
  for (const p of ["coin=xyz:TSLA&range=T", "coin=BTC&range=5m", "coin=BTC&range=constructor", ""]) assert.equal((await frage("/markets/bars?" + p)).status, 400, p);
});

test("MK-7 Aktien: Tag und Woche, ohne Werte vor dem Zeitraum oder aus der Zukunft, Schlüssel nur im Kopf", async () => {
  const { d } = await frage("/markets/bars?symbol=NVDA&range=W", { TIINGO_API_KEY: KEY });
  assert.deepEqual(d.points, [[Date.UTC(2026, 11, 29, 10), 133.5]]); assert.ok(aufrufe.every((u) => !u.includes(KEY)));
  for (const p of ["symbol=NVDA&range=J", "symbol=nv/../x&range=W", "symbol=&range=W"]) assert.equal((await frage("/markets/bars?" + p)).status, 400, p);
  assert.equal((await frage("/markets/bars?symbol=AAPL&range=W")).d.state, "UNAVAILABLE");
});

test("MK-8 Überlast bei Hyperliquid: leere Antwort wird einmal wiederholt", async () => {
  let n = 0; const f = (u, i) => (u.includes("hyperliquid") && ++n === 1 ? Promise.resolve(J(null)) : quelle(u, i));
  assert.equal((await frage("/markets/bars?coin=BTC&range=T", { __fetch: f })).d.points.length, 2); assert.equal(n, 2);
});
