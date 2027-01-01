import test from "node:test";
import assert from "node:assert/strict";
import { vor, lagen, umschalten, empfindlich, csv, KOSTEN } from "./makro.mjs";
test("Reihen: nur Werte vor dem Stichtag, Luecken fallen weg", () => {
  const r = csv("d,x\n2020-01-01,1.5\n2020-01-02,.\n2020-01-03,\n2020-01-06,2\n"); assert.deepEqual(r, [["2020-01-01", 1.5], ["2020-01-06", 2]]);
  assert.equal(vor(r, "2020-01-06"), 1.5); assert.equal(vor(r, "2020-01-07"), 2); assert.equal(vor(r, "2020-01-01"), null);
});
test("Lage: Schwellen fuer Zins und Oel ueber sechs Monate", () => {
  const z = [["2021-05-31", 0.1], ["2021-11-29", 0.6]], o = [["2021-05-31", 60], ["2021-11-29", 74]]; assert.deepEqual(lagen(["2021-11-30"], { dgs2: z, oel: o }), [{ zins: true, oel: false }]);
  assert.deepEqual(lagen(["2021-11-30"], { dgs2: [["2021-05-31", 0.2], z[1]], oel: [o[0], ["2021-11-29", 75]] }), [{ zins: false, oel: true }]);
});
test("Umschalten: Rendite und Kosten nur beim Wechsel", () => {
  const d = [0.01, 0.02, 0.03].map((netto, i) => ({ monat: "m" + i, netto, spy: 0.1 })), s = umschalten(d, [false, true, true], "spy", [0, 0, 0]); assert.deepEqual(s.map((x) => +x.netto.toFixed(6)), [0.01, +(0.1 - KOSTEN).toFixed(6), 0.1]);
  assert.ok(Math.abs(umschalten(d, [false, true, true], "geld", [0, 0.002, 0.002])[2].netto - 0.016) < 1e-12);
});
test("Empfindlichkeit: erkennt Aktien, die bei steigendem Wert leiden, ohne die Zukunft zu kennen", () => {
  const M = 60, S = 10, tage = Array.from({ length: M }, (_, i) => `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-28`), w = Array.from({ length: M }, (_, i) => Math.sin(i * 1.7)), reihe = tage.map((d, i) => [d.slice(0, 8) + "27", w[i]]);
  const bau = (bruch) => { const R = new Float32Array(M * S); for (let e = 0; e < M; e++) for (let s = 0; s < S; s++) R[e * S + s] = e + 1 < M ? (w[e + 1] - w[e]) * (s - 4.5) * (e >= bruch ? -1 : 1) * 0.01 : NaN; return { meta: { monate: tage.map((date) => ({ date, n: S })), N: M * S, horizonte: [1] }, R, S: Int32Array.from({ length: M * S }, (_, i) => i % S) }; };
  const a = empfindlich(bau(99), tage, reihe, "diff"), b = empfindlich(bau(40), tage, reihe, "diff"); assert.ok(a[0] !== a[0]); assert.equal(a[50 * S], 0); assert.equal(a[50 * S + 9], 1); assert.deepEqual([...a.slice(24 * S + S, 41 * S)], [...b.slice(24 * S + S, 41 * S)]);
});
