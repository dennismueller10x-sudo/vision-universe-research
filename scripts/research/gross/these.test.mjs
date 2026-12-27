import test from "node:test";
import assert from "node:assert/strict";
import { these } from "./these.mjs";
import { zufall } from "./suche.mjs";
/* Kunstwelt: Rendite = Wirkung x kuenftiges Wachstum. zaeh = wie stark sich Wachstum fortsetzt; hinweis = Merkmal, das kuenftiges Wachstum verraet. */
function welt({ wirkung, hinweis }) {
  const z = zufall(4), S = 150, spalten = ["ttmUmsatz1", "umsatzSchub"], monate = [], M = 108, g = Array.from({ length: S }, () => Array.from({ length: M + 12 }, () => 0)); for (let s = 0; s < S; s++) { let x = z(); for (let e = 0; e < M + 12; e++) { if (e % 12 === 0) x = z(); g[s][e] = x; } }
  const P = [], R = [], Sx = []; for (let e = 0; e < M; e++) { monate.push({ date: `${2010 + Math.floor(e / 12)}-${String((e % 12) + 1).padStart(2, "0")}-28`, n: S, spy: [0, 0, 0, 0, 0] }); for (let s = 0; s < S; s++) { P.push(g[s][e], hinweis ? g[s][e + 12] * 0.7 + z() * 0.3 : z()); R.push(NaN, NaN, NaN, wirkung * (g[s][e + 12] - 0.5) + (z() - 0.5) * 0.2, NaN); Sx.push(s); } }
  const N = M * S; return { meta: { N, K: 2, spalten, stetig: spalten, flaggen: [], horizonte: [1, 3, 6, 12, 24], monate, ids: [] }, P: Float32Array.from(P), roh: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: new Int32Array(N).fill(1), bps: new Float32Array(N).fill(5) };
}
const f = { id: "x", z: "ttmUmsatz1", h: 12 }, o = { baeume: 20, ab: 2013 };
test("Kurse folgen dem Geschaeft, aber nur ein Hinweis macht es nutzbar", () => {
  const a = these(welt({ wirkung: 0.4, hinweis: false }), f, o), b = these(welt({ wirkung: 0.4, hinweis: true }), f, o);
  assert.ok(a.mitWissenVonMorgen[4].mittel > 0.12 && a.mitWissenVonMorgen[0].mittel < -0.12); assert.ok(Math.abs(a.wissenVonHeute[4].mittel) < 0.05); assert.ok(Math.abs(a.vorhersage.Zehntel.mittel) < 0.05); assert.ok(a.vorhersage.trefferquote < 0.35);
  assert.ok(b.vorhersage.Zehntel.mittel > 0.12 && b.vorhersage.trefferquote > 0.7);
});
test("Ohne Zusammenhang kein Vorsprung, auch nicht mit Wissen von morgen", () => { const a = these(welt({ wirkung: 0, hinweis: true }), f, o); assert.ok(a.mitWissenVonMorgen.every((x) => Math.abs(x.mittel) < 0.02)); assert.ok(Math.abs(a.vorhersage.Zehntel.mittel) < 0.02); });
test("Folgetest: die Veraenderung ist schaetzbar, wenn ein Hinweis da ist, und nur dann", () => {
  for (const ziel of ["wechsel", "neu"]) { const a = these(welt({ wirkung: 0.4, hinweis: true }), f, { ...o, ziel }).vorhersage, b = these(welt({ wirkung: 0.4, hinweis: false }), f, { ...o, ziel }).vorhersage; assert.ok(a.Zehntel.mittel > 0.08, ziel + a.Zehntel.mittel); assert.ok(a.trefferquote > 2 * a.zufall); assert.ok(Math.abs(b.Zehntel.mittel) < 0.05); }
});
