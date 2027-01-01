import test from "node:test";
import assert from "node:assert/strict";
import { kundenStellen, verzeichnis, namenIn, kunden } from "./kunden.mjs";
import { sichtbar, studie, auswerten } from "./domino.mjs";

const V = verzeichnis([{ cik: "1", namen: ["Walmart Inc.", "WAL MART STORES INC"] }, { cik: "2", namen: ["APPLE INC"] }, { cik: "3", namen: ["McKesson Corp"] }, { cik: "4", namen: ["Emerging Markets Horizon Corp"] }, { cik: "5", namen: ["Engine Group Inc"] }, { cik: "6", namen: ["QUALCOMM INC/DE"] }], new Set(["engine", "emerging", "markets"]));
const K = (s) => kunden(kundenStellen(s), V, "99");
test("Grosskunden: Satz, Reihenfolge mit respectively, Tabelle; Sammelangaben und Forderungen zaehlen nicht", () => {
  assert.deepEqual(K("Sales to Wal-Mart Stores, Inc. and its affiliates represented approximately 24% of our net sales in 2012."), [["1", 24]]);
  assert.deepEqual(K("Direct sales to Apple and Qualcomm accounted for 29.8% and 11.1% of our net sales, respectively."), [["2", 29.8], ["6", 11.1]]);
  assert.deepEqual(K("The following customers accounted for 10% or more of net revenue:\nMcKesson Corporation 36 % 34 % 33 %\nEngine 26 % 28 %\nTotal 62 %"), [["3", 36]]);
  assert.deepEqual(K("Our three largest customers, Apple, Walmart and McKesson, collectively accounted for 68% of our revenue."), []);
  assert.deepEqual(K("Apple accounted for 40% of our accounts receivable at year end from customers."), []);
  assert.deepEqual(K("Sales to Apple represented less than 10% of our net sales."), []);
  assert.deepEqual(kunden([["s", "Sales to Apple represented 40% of our net sales."]], V, "2"), [], "nie die Firma selbst");
  assert.deepEqual(namenIn("we sell apple products to customers", V), [], "klein geschrieben ist kein Name");
});
test("Kein Blick in die Zukunft", () => {
  const z = [{ e: "2015-02-10", k: [["1", 20]] }, { e: "2016-02-10", k: [] }];
  assert.equal(sichtbar(z, "2015-02-10"), null); assert.equal(sichtbar(z, "2015-02-27").e, "2015-02-10"); assert.equal(sichtbar(z, "2016-03-31").k.length, 0); assert.equal(sichtbar(z, "2017-12-29"), null);
});
function markt(folge) {
  const dates = []; for (let d = Date.UTC(2009, 0, 1); d < Date.UTC(2020, 0, 1); d += 864e5) if (![0, 6].includes(new Date(d).getUTCDay())) dates.push(new Date(d).toISOString().slice(0, 10));
  const S = 120, T = dates.length, n = S * T, m = { dates, S, T, o: new Float64Array(n), h: new Float64Array(n), c: new Float64Array(n), rc: new Float64Array(n).fill(50), adv: new Float64Array(n).fill(1e9), rank: new Uint16Array(n).fill(1), terminal: new Int32Array(S).fill(-1), recovery: new Float64Array(S).fill(1) };
  let x = 11; const z = () => ((x = (x * 48271) % 2147483647) / 2147483647 - 0.5), mon = dates.map((d) => (+d.slice(0, 4) - 2009) * 12 + +d.slice(5, 7) - 1), schub = Array.from({ length: 20 }, () => Array.from({ length: 133 }, () => z() * 0.01));
  /* Titel 0-19 sind Kunden, 20-119 Zulieferer; der Schub des Kunden kommt beim Zulieferer einen Monat spaeter an. */
  for (let s = 0; s < S; s++) { let p = 100; for (let t = 0; t < T; t++) { m.o[s * T + t] = p; const k = s < 20 ? schub[s][mon[t]] : folge * (mon[t] ? schub[s % 20][mon[t] - 1] : 0); p *= 1 + z() * 0.02 + k; m.c[s * T + t] = m.h[s * T + t] = p; } }
  const st = studie(m, (s) => (s < 20 ? [] : Array.from({ length: 12 }, (_, j) => ({ e: 2008 + j + "-02-01", k: [["c" + (s % 20), 20]] }))), (c) => [+c.slice(1)]); return auswerten(st, st.monate.map(() => 0.005));
}
test("Eingebauter Dominoeffekt wird gefunden, reiner Zufall nicht", () => {
  const j = markt(0.5), n = markt(0); assert.ok(j.zeilen[0].bestanden && j.zeilen[0].obenUnten.abstand > 0.05); assert.equal(Math.round(j.zulieferer), 100); assert.ok(n.zeilen.every((q) => !q.bestanden));
});
