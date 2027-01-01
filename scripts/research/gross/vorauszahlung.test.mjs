import test from "node:test";
import assert from "node:assert/strict";
import { kalender, vergleich, pruefen, modell } from "./vorauszahlung.mjs";
import { zufall } from "./suche.mjs";
/* Je Aktie ein festes Merkmal (NaN = keine Vorauszahlungen); staerke = Mehrrendite je Monat fuer die obere Haelfte, modell = fuer alle mit Vorauszahlungen. */
function welt({ staerke = 0, modell = 0, S = 300, E = 100 }) {
  const z = zufall(5), monate = [], P = [], R = [], Sx = [], rang = [], m = Array.from({ length: S }, (_, s) => (s % 3 ? z() : NaN)), v = Array.from({ length: S }, z);
  for (let e = 0; e < E; e++) { monate.push({ date: `${2012 + Math.floor(e / 12)}-${String((e % 12) + 1).padStart(2, "0")}-28`, n: S }); for (let s = 0; s < S; s++) { P.push(m[s], v[s]); R.push((z() - 0.5) * 0.1 + (m[s] >= 0.5 ? staerke : 0) + (m[s] === m[s] ? modell : 0)); Sx.push(s); rang.push(s % 2 ? 1500 : 500); } }
  return { meta: { K: 2, spalten: ["vorauszahlungVorUmsatz", "lowVol"], horizonte: [1], monate }, P: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: Int32Array.from(rang), bps: new Float32Array(Sx.length) };
}
test("Echter Vorsprung wird gefunden, Geschaeftsmodell allein nicht", () => {
  const a = pruefen(welt({ staerke: 0.01 }))[1]; assert.ok(a.gegenGleichesModell.jahr > 0.04 && a.gegenGleichesModell.t > 3); assert.ok(a.fuenftel[4].jahr > a.fuenftel[0].jahr);
  const b = pruefen(welt({ modell: 0.01 }))[1]; assert.ok(Math.abs(b.gegenGleichesModell.jahr) < 0.03); assert.ok(b.gegenJede.jahr > 0.02 && b.modellGegenJede.t > 2);
});
test("Haltedauer endet nach zwoelf Monaten, Kosten senken den Ertrag", () => {
  const t = welt({}), k = 2; t.P.fill(NaN); for (let s = 0; s < 50; s++) t.P[s * k] = 1; const r = kalender(t, (p) => p >= 0.5); assert.ok(r[11] && !r[12]);
  t.bps.fill(60); const c = kalender(t, (p) => p >= 0.5); assert.ok(Math.abs(c[0].brutto - c[0].netto - 2 * 60 / 1e4 / 12) < 1e-9); assert.ok(vergleich(r, r).jahr === 0);
});
test("Modellvergleich im selben Feld: Marge allein taeuscht keinen Vorsprung vor, echter Vorsprung bleibt", () => {
  const bau = (echt) => { const z = zufall(11), S = 1200, n = Math.fround(NaN), monate = [], P = [], R = [], Sx = [], rang = [], g = Array.from({ length: S }, z), v = Array.from({ length: S }, z), mit = g.map((x) => z() < x);
    for (let e = 0; e < 80; e++) { monate.push({ date: `${2013 + Math.floor(e / 12)}-01-28`, n: S }); for (let s = 0; s < S; s++) { P.push(mit[s] ? 0.5 : n, 0.5, g[s], v[s]); R.push((z() - 0.5) * 0.1 + Math.floor(g[s] * 5) * 0.004 + (mit[s] ? echt : 0)); Sx.push(s); rang.push(s % 2 ? 1500 : 500); } }
    return { meta: { K: 4, spalten: ["vorauszahlung", "forderungVorUmsatz", "grossMargin", "lowVol"], horizonte: [1], monate }, P: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: Int32Array.from(rang), bps: new Float32Array(Sx.length) }; };
  const t = bau(0); assert.ok(modell(t, { felder: false }).jahr > 0.03); assert.ok(Math.abs(modell(t).jahr) < 0.015); assert.ok(modell(bau(0.005)).jahr > 0.045);
});
