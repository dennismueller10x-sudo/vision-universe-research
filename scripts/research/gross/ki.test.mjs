import test from "node:test";
import assert from "node:assert/strict";
import { lauf, fazit, ridge, satz } from "./ki.mjs";
import { gewinner, akte } from "./gewinner.mjs";
import { zufall } from "./suche.mjs";

function tafel(effekt) {
  const z = zufall(9), S = 150, monate = [], spalten = ["gpa", "umsatzSchub", "momentum12_1", "combo_x", "gewinnWende"], P = [], R = [], Sx = [], roh = [];
  for (let y = 2010; y < 2019; y++) for (let k = 1; k < 13; k++) monate.push({ date: `${y}-${String(k).padStart(2, "0")}-28`, n: S, spy: [0.01, 0.02, 0.04, 0.1, 0.2] });
  monate.forEach(() => { for (let s = 0; s < S; s++) { const v = [z(), z(), z(), z(), z() > 0.9 ? 1 : 0]; if (z() < 0.1) v[2] = NaN; P.push(...v); roh.push(v[1]); for (const h of [1, 3, 6, 12, 24]) R.push(effekt * h * (v[1] - 0.5) + (z() + z() + z() - 1.5) * 0.1 * Math.sqrt(h) + (effekt && v[4] && h >= 12 ? 1.2 : 0)); Sx.push(s); } });
  const N = monate.length * S; return { meta: { N, K: 5, spalten, stetig: ["umsatzSchub"], flaggen: ["gewinnWende"], horizonte: [1, 3, 6, 12, 24], monate, ids: Array.from({ length: S }, (_, i) => "ref_T" + i) }, P: Float32Array.from(P), roh: Float32Array.from(roh), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: new Int32Array(N).fill(1), bps: new Float32Array(N).fill(5) };
}
test("Lernende Modelle finden den eingebauten Zusammenhang und nur ihn", () => {
  const o = { name: "alles", ziel: 0, baeume: 20, ab: 2013 }, t = tafel(0.03), r = fazit([lauf(t, o), lauf(t, { ...o, schatten: 1 }), lauf(tafel(0), { ...o, name: "berichte" })]);
  const e = r.zeilen.filter((x) => x.satz === "alles"), n = r.zeilen.filter((x) => x.satz === "berichte"); assert.ok(e.every((x) => x.bestanden && x.vorsprungJeZeitraum > 0.004 && Math.abs(x.schatten[0]) < 0.006), JSON.stringify(e[0])); assert.ok(n.every((x) => !x.bestanden)); assert.equal(r.wichtig["alles · 1 Monat"][0][0], "umsatzSchub");
});
test("Merkmalssaetze trennen Kurs und Berichte, Mischsignale fehlen", () => {
  const m = tafel(0).meta; assert.deepEqual(satz(m, "kurs").map((x) => x[0]), ["momentum12_1"]); assert.deepEqual(satz(m, "berichte").map((x) => x[0]), ["gpa", "umsatzSchub", "gewinnWende"]);
});
test("Ridge trifft bekannte Gewichte", () => { const z = zufall(3), X = Array.from({ length: 4000 }, () => [z(), z()]), r = ridge(X, X.map((x) => 2 * x[0] - x[1]), 1e-6); assert.ok(Math.abs(r.b[0] - 2) < 0.01 && Math.abs(r.b[1] + 1) < 0.01); });
test("Gewinner: Merkmal vor dem Anstieg wird erkannt", () => {
  const t = tafel(0.01), g = gewinner(t)[0]; assert.equal(g.zeilen[0].merkmal, "gewinnWende"); assert.ok(g.zeilen[0].faktorBis2017 > 2 && g.zeilen[0].faktorAb2018 === null || g.zeilen[0].faktorBis2017 > 2); assert.ok(g.zeilen[0].renditeMehr[0] > 0.5); assert.equal(akte(t, "T3").length, 108); assert.equal(akte(t, "XX"), null);
});
