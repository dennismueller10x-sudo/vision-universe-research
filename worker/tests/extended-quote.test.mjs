/* GET /quote (24x5, nur Anzeige; worker/src/extended-quote.mjs, Owner-Auftrag 08.12.2026). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { installiereLaufzeit } from "./harness.mjs";

installiereLaufzeit();
const Q = await import("../src/extended-quote.mjs");
const worker = (await import("../src/index.mjs")).default;
const ORIGIN = "https://research.visionuniverse.de";
const NACHT = Date.UTC(2026, 11, 8, 2, 0, 0);   // 07.12. 21:00 ET -> Nachthandel fuer den 08.12.
const ROW = { ticker: "NVDA", timestamp: "2026-12-07T21:00:05.1-05:00", tngoLast: 133.4, lqRefPrice: 133.4,
  lqBidPrice: 133.3, lqAskPrice: 133.5, prevClose: 130.87, prevDate: "2026-12-07T00:00:00Z", open: 1, volume: 5 };

function anbieter(antworten) {
  const aufrufe = [];
  const f = async (url, init) => {
    aufrufe.push({ url, auth: init && init.headers && init.headers.Authorization });
    for (const [muster, body, status] of antworten) {
      if (url.includes(muster)) return new Response(JSON.stringify(body), { status: status || 200 });
    }
    return new Response("[]", { status: 200 });
  };
  return { f, aufrufe };
}
const anfrage = (pfad, origin) => new Request("https://live.visionuniverse.de" + pfad, { headers: origin === null ? {} : { Origin: origin || ORIGIN, "CF-Connecting-IP": "1.2.3.4" } });

test("XQ-1 Symbolliste: gross, eindeutig, gueltig, begrenzt", () => {
  assert.deepEqual(Q.parseSymbols("nvda, AAPL,nvda"), ["AAPL", "NVDA"]);
  assert.equal(Q.parseSymbols(""), null);
  assert.equal(Q.parseSymbols("NVDA,<x>"), null);
  assert.equal(Q.parseSymbols(Array.from({ length: 21 }, (_, i) => "A" + i).join(",")), null);
});

test("XQ-2 24x5 zuerst: Kurs, Zeitstempel, Phase des Zeitstempels, nur Anzeige", async () => {
  const a = anbieter([["/tiingo/equity/intraday?tickers=nvda", [ROW]]]);
  const r = await Q.buildQuote(["NVDA"], { apiKey: "k", fetchImpl: a.f, now: () => NACHT });
  assert.equal(r.state, "AVAILABLE");
  assert.equal(r.phase, "OVERNIGHT"); assert.equal(r.phaseLabel, "Nachthandel"); assert.equal(r.usage, "DISPLAY_ONLY");
  assert.deepEqual(r.items[0], { symbol: "NVDA", price: 133.4, at: "2026-12-08T02:00:05.100Z", bid: 133.3, ask: 133.5,
    prevClose: 130.87, prevDate: "2026-12-07", phase: "OVERNIGHT", source: "TIINGO_24X5" });
  assert.equal(a.aufrufe.length, 1);
  assert.equal(a.aufrufe[0].auth, "Token k");
});

test("XQ-3 Rueckfall IEX bei Fehler oder fehlendem Titel; ohne Daten UNAVAILABLE", async () => {
  const iex = { ticker: "AAPL", timestamp: "2026-12-07T21:00:00+00:00", tngoLast: 190.1, prevClose: 189 };
  const a = anbieter([["/tiingo/equity/intraday", { detail: "x" }, 500], ["/iex?tickers=aapl", [iex]]]);
  const r = await Q.buildQuote(["AAPL"], { apiKey: "k", fetchImpl: a.f, now: () => NACHT });
  assert.equal(r.items[0].source, "TIINGO_IEX"); assert.equal(r.items[0].phase, "AFTER_HOURS");
  assert.match(r.sourceErrors[0], /^TIINGO_24X5:HTTP_500/);
  const leer = await Q.buildQuote(["AAPL"], { apiKey: "k", fetchImpl: anbieter([]).f, now: () => NACHT });
  assert.deepEqual([leer.state, leer.missing], ["UNAVAILABLE", ["AAPL"]]);
  const ohne = await Q.buildQuote(["AAPL"], { apiKey: "", now: () => NACHT });
  assert.deepEqual(ohne.sourceErrors, ["TIINGO_KEY_MISSING"]);
});

test("XQ-4 Worker: /quote nur fuer eigene Urspruenge, Schluessel nie in der Antwort", async () => {
  const a = anbieter([["/tiingo/equity/intraday", [ROW]]]);
  const env = { TIINGO_API_KEY: "geheim-4711", __fetch: a.f, __now: () => NACHT };
  const fremd = await worker.fetch(anfrage("/quote?symbols=NVDA", "https://evil.example"), env, {});
  assert.equal(fremd.status, 403);
  const schlecht = await worker.fetch(anfrage("/quote?symbols="), env, {});
  assert.equal(schlecht.status, 400);
  const ok = await worker.fetch(anfrage("/quote?symbols=NVDA"), env, {});
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("access-control-allow-origin"), ORIGIN);
  const text = await ok.text();
  assert.ok(!text.includes("geheim-4711"));
  assert.equal(JSON.parse(text).items[0].price, 133.4);
});
