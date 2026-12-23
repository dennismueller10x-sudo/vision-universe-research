// Breitsuche: Gegentests auf künstlichen Daten mit bekanntem Ergebnis. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combos, makeRunner, bookId, decodeBook, plainIndex, regimeReturn, realityCheck, blockDraws, search, BOOKS, PLAIN, KEYS, SLOTS, UNI } from './breitsuche.mjs';

const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const sh = (n) => new Float32Array(new SharedArrayBuffer(n * 4));
/** 1.000 Titel, 27 Zufallsmerkmale; Merkmal `good` hebt die Rendite um `edge` je Rang. */
function field({ E = 120, top = 1000, good = -1, edge = 0, seed = 7 } = {}) {
  const u = rng(seed), K = KEYS.length, N = E * top, i32 = (n) => new Int32Array(new SharedArrayBuffer(n * 4));
  const d = { E, K, top, S: top, sid: i32(N), len: i32(E).fill(top), pct: sh(N * K), ret: sh(N), bps: sh(N).fill(0.0005), inv: sh(N), cap: sh(N), on: new Uint8Array(new SharedArrayBuffer(E)).fill(1), year: i32(E) };
  for (let e = 0; e < E; e++) { d.year[e] = 2011 + Math.floor(e / 12); d.on[e] = e % 5 ? 1 : 0; for (let j = 0; j < top; j++) { const i = e * top + j; d.sid[i] = j; d.inv[i] = 1 + u(); d.cap[i] = top - j; for (let k = 0; k < K; k++) d.pct[i * K + k] = u(); d.ret[i] = 0.01 + (u() - 0.5) * 0.2 + (good >= 0 ? edge * (d.pct[i * K + good] - 0.5) : 0); } }
  return d;
}

test('Suchraum: Zahl der Auswahlen, Buchnummern umkehrbar', () => {
  assert.equal(combos().length, 27 + 351 + 2925 + 17550); assert.equal(combos().length * BOOKS * 2, 3002832);
  const seen = new Set(); for (let u = 0; u < 3; u++) for (let n = 0; n < 4; n++) for (let w = 0; w < 3; w++) for (let b = 0; b < 2; b++) { const k = bookId(u, n, w, b); assert.deepEqual(decodeBook(k), { b, w, n, u }); seen.add(k); }
  assert.equal(seen.size, BOOKS); assert.equal([...seen].filter((k) => plainIndex(k) >= 0).length, PLAIN);
});

test('Schnelle Rechnung stimmt mit einer einfachen, unabhängigen Nachrechnung überein', () => {
  const d = field({ E: 14 }), parts = [2, 9, 20], got = {}; makeRunner(d)(parts, (id, e, r) => { (got[id] ||= [])[e] = r; });
  for (const [u, n, w, b] of [[2, 1, 0, 0], [0, 0, 1, 0], [1, 3, 2, 1], [2, 2, 0, 1]]) {
    let old = new Map(), held = [];
    for (let e = 0; e < d.E; e++) {
      const at = (j) => e * d.top + j, order = Array.from({ length: UNI[u] }, (_, j) => [j, parts.reduce((a, k) => a + d.pct[at(j) * d.K + k], 0)]).sort((x, y) => y[1] - x[1]).map((x) => x[0]), N = SLOTS[n];
      const keep = b ? held.filter((j) => order.indexOf(j) >= 0 && order.indexOf(j) < 2 * N) : []; held = [...keep, ...order.filter((j) => !keep.includes(j))].slice(0, N);
      const raw = held.map((j) => (w === 0 ? 1 : w === 1 ? d.cap[at(j)] : d.inv[at(j)])), s = raw.reduce((a, x) => a + x, 0), now = new Map(held.map((j, i) => [j, raw[i] / s]));
      let turn = 0; for (const j of new Set([...now.keys(), ...old.keys()])) turn += Math.abs((now.get(j) || 0) - (old.get(j) || 0));
      const want = held.reduce((a, j) => a + now.get(j) * d.ret[at(j)], 0) - turn * 0.0005;
      assert.ok(Math.abs(got[bookId(u, n, w, b)][e] - want) < 1e-6, `${[u, n, w, b]} Monat ${e}`); old = now;
    }
  }
});

test('Marktphase: draußen 0 %, Ein- und Ausstieg kosten', () => {
  assert.equal(regimeReturn(1, 1, 0.02, 0.001), 0.02); assert.ok(Math.abs(regimeReturn(1, 0, 0.02, 0.001) - 0.019) < 1e-12); assert.equal(regimeReturn(0, 1, 0.02, 0.001), -0.001); assert.equal(regimeReturn(0, 0, 0.02, 0.001), 0);
});

test('Zufallstest: Bester aus Rauschen ist nicht auffällig, ein echter Vorsprung schon', () => {
  const E = 180, n = 400, u = rng(11), X = new Float32Array(n * E); for (let i = 0; i < X.length; i++) X[i] = (u() + u() + u() - 1.5) * 0.06;
  const p = (r) => r.max.filter((q) => q[1] >= r.bt).length / r.max.length, draws = blockDraws(E, 200);
  assert.ok(p(realityCheck(X, n, E, draws)) > 0.05); for (let e = 0; e < E; e++) X[e] += 0.02; assert.ok(p(realityCheck(X, n, E, draws)) < 0.02);
});

test('Suche: reines Rauschen besteht nicht, ein eingebauter Vorteil wird allein aus Vorjahren gefunden', async () => {
  const sets = combos().filter((c) => c.length <= 1), spy = Array(120).fill(0.01), opt = { sets, workers: 2, reps: 50, first: 2016, split: 2016, mix: [20, 100] };
  const noise = await search(field(), spy, opt), real = await search(field({ good: 4, edge: 0.06 }), spy, opt);
  assert.ok(noise.walk.W2.cagr < noise.walk.W2.spy + 0.06); assert.ok(real.walk.W2.cagr > real.walk.W2.spy + 0.1); assert.ok(real.walk.W2.p < 0.05);
  assert.equal(noise.distribution.depots, 27 * BOOKS * 2); assert.ok(real.picks.every((x) => x.bestes.merkmale.length === 1)); assert.ok(real.zufallstest.pBesterStudentisiert < 0.05);
});
