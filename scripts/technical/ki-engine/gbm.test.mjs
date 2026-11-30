/* KI-Engine: Gradient Boosting lernt einen bekannten Zusammenhang, ist deterministisch und behandelt fehlende Werte. */
import test from "node:test";
import assert from "node:assert/strict";
import { fitGBM, predict, rng } from "./gbm.mjs";

function data(n, seed) {
  const r = rng(seed), X = [], y = [];
  for (let i = 0; i < n; i++) { const a = r(), b = r(), c = r(); X.push(Float32Array.from([a, b, i % 7 === 0 ? NaN : c])); y.push((a > 0.5 ? 0.6 : 0.2) + 0.3 * b + 0.02 * (r() - 0.5)); }
  return { X, y };
}

test("KI-1 · lernt den Zusammenhang (Fehler klein gegen den Mittelwert)", () => {
  const { X, y } = data(4000, 7), m = fitGBM(X, y, { trees: 80, depth: 3, minLeaf: 20, seed: 3 });
  const t = data(1000, 99), mean = y.reduce((a, b) => a + b, 0) / y.length;
  let se = 0, s0 = 0; t.X.forEach((x, i) => { se += (predict(m, x) - t.y[i]) ** 2; s0 += (mean - t.y[i]) ** 2; });
  assert.ok(se / s0 < 0.1, "Restfehler " + (se / s0).toFixed(3));
  assert.ok(m.gain[0] > m.gain[2] && m.gain[1] > m.gain[2], "wichtige Merkmale vorn");
});

test("KI-2 · gleicher Startwert, gleiches Modell; fehlende Werte erlaubt", () => {
  const { X, y } = data(1500, 5), a = fitGBM(X, y, { trees: 20, seed: 11, minLeaf: 20 }), b = fitGBM(X, y, { trees: 20, seed: 11, minLeaf: 20 });
  const x = Float32Array.from([0.7, 0.3, NaN]);
  assert.equal(predict(a, x), predict(b, x));
  assert.ok(Number.isFinite(predict(a, x)));
});
