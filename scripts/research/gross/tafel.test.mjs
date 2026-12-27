import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { allocate, setSecurity, finalize } from "../backtest2/market.mjs";
import { tafel, schreiben, lesen, FLAGGEN } from "./tafel.mjs";
import { zufall } from "./suche.mjs";

const dates = []; for (let d = Date.UTC(2007, 0, 1); d < Date.UTC(2012, 6, 1); d += 864e5) if (![0, 6].includes(new Date(d).getUTCDay())) dates.push(new Date(d).toISOString().slice(0, 10));
const T = dates.length, S = 70, z = zufall(4);
function markt(aendern = null) {
  const m = allocate(dates, Array.from({ length: S }, (_, s) => "ref_T" + s)), y = zufall(4);
  for (let s = 0; s < S; s++) { let p = 50; const c = new Float64Array(T), o = new Float64Array(T); for (let t = 0; t < T; t++) { o[t] = p; p *= 1 + (y() - 0.495) * 0.03; c[t] = p; if (aendern && t > aendern) { c[t] = p * 3; } } setSecurity(m, s, { o, h: c.map((x, t) => Math.max(x, o[t])), l: c.map((x, t) => Math.min(x, o[t])), c, rc: c, v: new Float64Array(T).fill(1e6 + s) }); }
  let q = 100; return finalize(m, Float64Array.from({ length: T }, () => (q *= 1.0003)));
}
const quartale = { merkmale: ["umsatz", "ttmUmsatz1", "ttmUmsatz2", "ersterGewinn"], firmen: Object.fromEntries(Array.from({ length: S }, (_, s) => ["c" + s, Array.from({ length: 14 }, (_, k) => [`${2009 + (k >> 2)}-${["02", "05", "08", "11"][k & 3]}-10`, "2009-01-01", z(), 0.1, 0.2, s % 5 ? 0 : 1])])) };
const texte = new Map(Array.from({ length: S }, (_, s) => ["c" + s, [{ e: "2010-02-20", aehnlich: z(), neueRisiken: z(), last: z(), laenge: z(), aehnlichMda: null, aehnlichRisiko: z(), zweifel: 0, schwaeche: 1 }]]));
const bau = (m) => tafel(m, () => null, (s) => "c" + s, { texte, quartale, zulieferer: new Map([["c1", [{ e: "2009-12-01", k: [["c2", 30]] }]]]), titelOf: (c) => [+c.slice(1)], bench: { SPY: dates.map((d, i) => [d, 100 * 1.0003 ** i]) } });
test("Tafel: Spalten, Raenge, Kennzeichen, Renditen und Ablage", () => {
  const t = bau(markt()), { spalten: sp, K, N, monate, horizonte } = t.meta, w = (r, k) => t.P[r * K + sp.indexOf(k)], e0 = monate.findIndex((x) => x.date.startsWith("2010-03")), r0 = monate.slice(0, e0).reduce((a, x) => a + x.n, 0);
  assert.equal(new Set(sp).size, K); assert.equal(t.S.length, N); assert.ok(sp.includes("M_MINERVINI") && FLAGGEN.every((k) => sp.includes(k)));
  const r5 = r0 + [...t.S.slice(r0, r0 + monate[e0].n)].indexOf(5), r1 = r0 + [...t.S.slice(r0, r0 + monate[e0].n)].indexOf(1);
  assert.equal(w(r5, "ersterGewinn"), 1); assert.equal(w(r1, "ersterGewinn"), 0); assert.equal(w(r5, "schwaeche"), 1); assert.ok(w(r5, "umsatz") > 0 && w(r5, "umsatz") <= 1); assert.ok(w(r5, "aehnlichMda") !== w(r5, "aehnlichMda"));
  assert.ok(w(r1, "D1") === w(r1, "D1") && w(r5, "D1") !== w(r5, "D1")); assert.ok(w(r5, "reaktion") > 0 && w(r5, "geschaeftVorKurs1") > 0);
  assert.ok(Math.abs(t.R[r5 * 5]) < 0.5 && horizonte.length === 5); assert.ok(monate.at(-1).spy[4] === null && monate[0].spy[0] > 0);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tf-")); schreiben(d, t); const u = lesen(d); fs.rmSync(d, { recursive: true }); assert.deepEqual(u.R, t.R); assert.deepEqual(u.meta, JSON.parse(JSON.stringify(t.meta)));
});
test("Kein Blick in die Zukunft: spaetere Kurse aendern kein Merkmal davor", () => {
  const a = bau(markt()), tag = a.meta.monate[12].date, b = bau(markt(dates.indexOf(tag))), n = a.meta.monate.slice(0, 13).reduce((s, x) => s + x.n, 0) * a.meta.K; assert.ok(n > 1000); assert.deepEqual(a.P.slice(0, n), b.P.slice(0, n));
});
