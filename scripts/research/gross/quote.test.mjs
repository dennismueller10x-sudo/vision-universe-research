import test from "node:test";
import assert from "node:assert/strict";
import { markt, zeichen, quoten, mitQuote, holm, REIHEN } from "./quote.mjs";
const monate = Array.from({ length: 60 }, (_, i) => `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
const reihen = (f) => Object.fromEntries(REIHEN.map((k) => [k, new Map(monate.map((m, i) => [m, f(k, i)]))]));
test("French-Datei: nur Monatszeilen, Markt mit Tagesgeld", () => { const q = markt("Kopf\n,Mkt-RF,SMB,HML,RF\n200001,  1.00, 0, 0, 0.50\n  2000,  9, 1, 1, 5\n"); assert.equal(q.size, 1); assert.ok(Math.abs(q.get("2000-01").markt - 0.015) < 1e-12); });
test("Alarm nutzt nur Makrowerte bis zum Vormonat", () => {
  const M = new Map(monate.map((m) => [m, { markt: 0.01, geld: 0 }])), ruhig = reihen((k) => ({ GS10: 4, TB3MS: 3, CPIAUCSL: 100 })[k] ?? 5), z = zeichen("2003-06", ruhig, M); assert.deepEqual(Object.values(z), Array(7).fill(false));
  ruhig.FEDFUNDS.set("2003-06", 9); assert.equal(zeichen("2003-06", ruhig, M).S1, false); assert.equal(zeichen("2003-07", ruhig, M).S1, true);
});
test("Quoten, Kosten und Holm", () => {
  const z = { S1: true, S2: true, S3: false, S4: false, S5: false, S6: false, S7: true }, q = quoten(z); assert.equal(q.S1, 0.5); assert.equal(q.S3, 1); assert.equal(q.S8, 0.75); assert.equal(q.S9, 0);
  const a = mitQuote([{ aktien: 0.1, geld: 0 }, { aktien: 0.1, geld: 0 }], [0.5, 0.5]); assert.ok(Math.abs(a[0] - 0.049) < 1e-12 && Math.abs(a[1] - 0.05) < 1e-12); assert.deepEqual(holm({ a: 0.01, b: 0.04 }), { a: 0.02, b: 0.04 });
});
