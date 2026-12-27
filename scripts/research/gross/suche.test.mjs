import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { lauf, fazit, partner, zufall, zeilen, werte, branchen, ZIELE, RUNDEN, REGELN } from "./suche.mjs";
import { meldung } from "./tafel.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-")), gitter = path.join(dir, "gitter");
execFileSync("gcc", ["-O3", "-march=native", "-o", gitter, path.join(import.meta.dirname, "gitter.c"), "-lm", "-lpthread"]);
test.after(() => fs.rmSync(dir, { recursive: true }));
/* Kuenstliche Tafel: 160 Titel, 2010 bis 2024, 6 Merkmale. effekt: Titel mit a und b hoch steigen danach staerker. */
function tafel(effekt) {
  const z = zufall(5), S = 160, monate = [], K = 7, spalten = ["a", "b", "c", "d", "e", "f", "flag"], P = [], R = [], Sx = [];
  for (let y = 2010; y < 2025; y++) for (let k = 1; k < 13; k++) monate.push({ date: `${y}-${String(k).padStart(2, "0")}-28`, n: S, spy: [0.01, 0.02, 0.04, 0.1, 0.2] });
  const basis = Array.from({ length: S }, () => Array.from({ length: 6 }, z));
  monate.forEach(() => { for (let s = 0; s < S; s++) { const v = basis[s].map((x) => 0.5 * x + 0.5 * z()); P.push(...v, z() > 0.5 ? 1 : 0); const g = effekt && v[0] >= 0.5 && v[1] >= 0.5 ? 0.03 : 0; for (const h of [1, 3, 6, 12, 24]) R.push(Math.max(-0.95, g * h + (z() + z() + z() - 1.5) * 0.12 * Math.sqrt(h))); Sx.push(s); } });
  const N = monate.length * S;
  return { meta: { N, K, spalten, flaggen: ["flag"], horizonte: [1, 3, 6, 12, 24], monate, ids: Array.from({ length: S }, (_, i) => "t" + i) }, P: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: new Int32Array(N).fill(1), bps: new Float32Array(N).fill(5) };
}
const alle = (t, sch) => sch.flatMap((schatten) => RUNDEN.map((_, runde) => lauf(t, { runde, schatten, gitter, tiefe: 3, faeden: 2, regeln: { ...REGELN, behalten: 500, regeln: 10 } })));
test("Eingebauter Zusammenhang wird gefunden und haelt in den Pruefjahren; vertauschte Renditen zeigen nichts", () => {
  const t = tafel(true), r = fazit(alle(t, [0, 1, 2]));
  assert.ok(r.geprueft > 10000); const m = r.ziele[0]; assert.ok(m.vorsprungJeZeitraum > 0.01 && m.t > 5 && m.pHolm < 0.05, JSON.stringify(m).slice(0, 300));
  assert.ok(m.runden[2].beste[0].regel.some((x) => x.startsWith("a:"))); assert.ok(Math.abs(m.schattenMittel) < 0.006); assert.ok(m.runden[2].besterLernT > 3 * Math.max(...m.runden[2].besterLernTSchatten) / 2);
});
test("Reiner Zufall besteht nicht", () => { assert.ok(fazit(alle(tafel(false), [0, 1])).ziele.every((z) => !z.bestanden)); });
test("Das Gitter rechnet genau wie die einfache Nachrechnung", () => {
  const t = tafel(true), a = lauf(t, { runde: 0, gitter, tiefe: 2, faeden: 1, regeln: { ...REGELN, behalten: 5000, regeln: 1 } }), b = lauf(t, { runde: 0, gitter, tiefe: 2, faeden: 4, regeln: { ...REGELN, behalten: 5000, regeln: 1 } });
  assert.equal(a.geprueft, b.geprueft); assert.deepEqual(a.ziele, b.ziele); assert.deepEqual(a.ziele[0].einzeln[0].regel, ["a: obere Hälfte", "b: obere Hälfte"]);
});
test("Lernjahre enden vor den Pruefjahren, auch mit Haltedauer; Schatten vertauscht nur innerhalb des Monats", () => {
  const t = tafel(false), z = zeilen(t, RUNDEN[0], 1000), v = werte(t, z.lernen, ZIELE[3], partner(t, 0, 1000), z.ersterTest);
  assert.equal(t.meta.monate[z.ersterTest].date, "2016-01-28"); z.lernen.forEach(([, e], i) => assert.equal(v[i] === v[i], e + 12 <= z.ersterTest));
  const p = partner(t, 3, 1000); assert.ok(p.some((x, i) => x !== i)); assert.ok(p.every((x, i) => Math.floor(x / 160) === Math.floor(i / 160))); assert.equal(new Set(p).size, p.length);
});
test("Meldung erst am Tag nach der Einreichung und hoechstens 200 Tage", () => {
  const ev = [["2020-05-01", "2020-03-31", 1], ["2020-08-01", "2020-06-30", 2]]; assert.equal(meldung(ev, "2020-05-01"), null); assert.equal(meldung(ev, "2020-08-31")[2], 2); assert.equal(meldung(ev, "2021-03-31"), null);
});
test("Branchenvergleich: Vorsprung zur eigenen Branche; kleine Branchen und Titel ohne SIC fallen heraus; Rangband", () => {
  const t = tafel(false); t.meta.sic = t.meta.ids.map((_, i) => (i < 80 ? "7372" : i < 156 ? "2834" : i < 159 ? "100" : null)); const f = branchen(t);
  assert.deepEqual([f[0], f[80], f[156], f[159]], [73, 28, 1, -1]);
  const z = zeilen(t, RUNDEN[0], 1000), v = werte(t, z.lernen, ZIELE[0], partner(t, 0, 1000), z.ersterTest, f), s = (a, b) => z.lernen.reduce((x, [r, e], i) => (e === 3 && t.S[r] >= a && t.S[r] < b ? x + v[i] : x), 0);
  assert.ok(Math.abs(s(0, 80)) < 1e-4 && Math.abs(s(80, 156)) < 1e-4); assert.ok(z.lernen.every(([r], i) => t.S[r] < 156 || v[i] !== v[i]));
  t.rang.forEach((_, i) => { t.rang[i] = t.S[i] < 100 ? 500 : 1500; }); const k = zeilen(t, RUNDEN[0], 2000, 1001), p = partner(t, 2, 2000, 1001);
  assert.ok(k.lernen.length > 0 && k.lernen.every(([r]) => t.S[r] >= 100)); assert.ok(p.every((x, i) => (t.rang[i] === 500 ? x === i : t.rang[x] === 1500)));
  assert.ok(lauf(t, { runde: 0, gitter, rang: 2000, branche: true, tiefe: 2, faeden: 2, regeln: { ...REGELN, behalten: 200, regeln: 5 } }).ziele[0].reihe.length > 0);
});
