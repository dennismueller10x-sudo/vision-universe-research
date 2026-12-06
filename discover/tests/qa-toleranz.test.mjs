import { test } from "node:test";
import assert from "node:assert/strict";
import { istErlaubter404, lies, ladeShards, datenzweigPraefixe, istErlaubterDatenzweig404, ladeDatenzweigPraefixe } from "../../scripts/discover/qa-toleranz.mjs";

const URL = (s) => "http://127.0.0.1:8765/supertrader/data/sf-candidates/ticker/" + s + ".json";

test("QT-1 404 auf einen sf-candidates-Shard, der NICHT in tickerShards steht, ist kein Befund", () => {
  assert.equal(istErlaubter404({ status: 404, url: URL("TX") }, ["AA", "AB"]), true);
  assert.equal(istErlaubter404({ status: 404, url: URL("TX") + "?v=1" }, new Set(["AA"])), true);
});

test("QT-2 steht der Shard in tickerShards und fehlt trotzdem, bleibt es ein Fehler (echte Luecken bleiben sichtbar)", () => {
  assert.equal(istErlaubter404({ status: 404, url: URL("AA") }, ["AA", "AB"]), false);
});

test("QT-3 keine pauschale 404-Ausnahme: anderer Pfad, anderer Status, fehlende Liste", () => {
  assert.equal(istErlaubter404({ status: 404, url: "http://127.0.0.1:8765/supertrader/data/signals.json" }, ["AA"]), false);
  assert.equal(istErlaubter404({ status: 404, url: "http://127.0.0.1:8765/supertrader/data/sf-candidates/summary.json" }, ["AA"]), false);
  assert.equal(istErlaubter404({ status: 500, url: URL("TX") }, ["AA"]), false);
  assert.equal(istErlaubter404({ status: 403, url: URL("TX") }, ["AA"]), false);
  assert.equal(istErlaubter404(null, ["AA"]), false);
});

test("QT-4 ohne lesbare tickerShards-Liste gibt es keine Toleranz (kein stilles 'alles erlaubt')", () => {
  assert.equal(lies({}), null);
  assert.equal(lies(null), null);
  assert.equal(lies({ tickerShards: "AA" }), null);
  assert.deepEqual([...lies({ tickerShards: ["AA", "AB"] })], ["AA", "AB"]);
});

test("QT-5 ladeShards liest tickerShards aus der Datei; nicht lesbar oder ohne Liste: null (keine Toleranz)", async () => {
  const mit = await ladeShards(async () => JSON.stringify({ tickerShards: ["AA", "AB"] }), "file:///x/scripts/discover/browser-qa.mjs");
  assert.deepEqual([...mit], ["AA", "AB"]);
  assert.equal(await ladeShards(async () => { throw new Error("ENOENT"); }, "file:///x/scripts/discover/browser-qa.mjs"), null);
  assert.equal(await ladeShards(async () => "{}", "file:///x/scripts/discover/browser-qa.mjs"), null);
});

const REG = { domains: [
  { id: "shortData", phase: "BRANCH_ONLY", pendingFirstRun: true, prefixes: ["quant/data/market/short/"] },
  { id: "kiDepots", phase: "BRANCH_ONLY", paths: ["quant/data/product/ki-depots-v1.json"] },
  { id: "laeuft", phase: "BRANCH_ONLY", prefixes: ["quant/data/market/laeuft/"] },
  { id: "dual", phase: "DUAL_WRITE", pendingFirstRun: true, prefixes: ["quant/data/market/dual/"] }
] };
const SHORT = (s) => "http://127.0.0.1:8765/quant/data/market/short/rows/" + s + ".json";

test("QT-5 Praefixe nur aus BRANCH_ONLY-Datenarten, die noch auf den ersten Lauf warten", () => {
  assert.deepEqual(datenzweigPraefixe(REG), ["quant/data/market/short/"]);
  assert.deepEqual(datenzweigPraefixe({}), []);
  assert.deepEqual(datenzweigPraefixe(null), []);
});

test("QT-6 404 unter einem solchen Praefix ist kein Befund; anderer Pfad, anderer Status, Datenart im Lauf bleiben Befunde", () => {
  const p = datenzweigPraefixe(REG);
  assert.equal(istErlaubterDatenzweig404({ status: 404, url: SHORT("CS") }, p), true);
  assert.equal(istErlaubterDatenzweig404({ status: 404, url: SHORT("CS") + "?v=2" }, p), true);
  assert.equal(istErlaubterDatenzweig404({ status: 404, url: "http://127.0.0.1:8765/quant/data/market/laeuft/x.json" }, p), false);
  assert.equal(istErlaubterDatenzweig404({ status: 404, url: "http://127.0.0.1:8765/quant/data/market/shortx/a.json" }, p), false);
  assert.equal(istErlaubterDatenzweig404({ status: 500, url: SHORT("CS") }, p), false);
  assert.equal(istErlaubterDatenzweig404({ status: 404, url: SHORT("CS") }, []), false);
  assert.equal(istErlaubterDatenzweig404(null, p), false);
});

test("QT-7 ohne lesbare Registry gibt es keine Toleranz", async () => {
  assert.deepEqual(await ladeDatenzweigPraefixe(async () => { throw new Error("weg"); }, "file:///x/y/z.mjs"), []);
});
