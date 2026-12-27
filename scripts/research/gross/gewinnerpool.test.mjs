import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedingung, pool, profil } from "./gewinnerpool.mjs";
import { zufall } from "./suche.mjs";
/* gut = Merkmal, das Verdreifacher ankuendigt; wild = nur Schwankung (gleich viele Verdreifacher wie Abstuerze). */
function welt(art) {
  const z = zufall(3), S = 200, spalten = ["lowVol", "gut", "fl"], monate = [], P = [], R = [], Sx = [];
  for (let e = 0; e < 60; e++) { monate.push({ date: `${2016 + Math.floor(e / 12)}-${String((e % 12) + 1).padStart(2, "0")}-28`, n: S, spy: [0, 0, 0, 0.1, 0.2] }); for (let s = 0; s < S; s++) { const v = z(), g = z(), treffer = art === "gut" ? g >= 0.8 : v <= 0.2, x = treffer ? (z() < 0.3 ? 2.5 : art === "gut" ? 0 : -0.75 * 1.43) : 0; P.push(v, g, 0); R.push(NaN, NaN, NaN, x, x); Sx.push(s); } }
  const N = Sx.length; return { meta: { N, K: 3, spalten, stetig: ["lowVol", "gut"], flaggen: ["fl"], horizonte: [1, 3, 6, 12, 24], monate, ids: [] }, P: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: new Int32Array(N).fill(1), bps: new Float32Array(N) };
}
const runden = (q) => [0, 1].map((runde) => ({ runde, regeln: [[q], [q, "nicht fl"]] }));
test("Echter Hinweis schlaegt alle und die gleich stark schwankenden Aktien", () => { const r = pool(welt("gut"), runden("gut: oberstes Fünftel"), { groessen: [25] })[1]; assert.ok(r.vorAllen.mittel > 0.4 && r.vorSchwankenden.mittel > 0.4); assert.ok(r.depot.verdreifacht > 0.2 && r.depot.halbiert === 0); });
test("Reine Schwankung: viele Verdreifacher, aber kein Vorsprung vor gleich stark schwankenden", () => { const r = pool(welt("wild"), runden("lowVol: unterstes Fünftel"), { groessen: [25] })[1]; assert.ok(r.depot.verdreifacht > 0.2 && r.depot.halbiert > 0.5); assert.ok(Math.abs(r.vorSchwankenden.mittel) < 0.1); });
test("Abgelegte Regeln sind lesbar", () => { const d = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "gewinner-regeln.json"), "utf8")), n = [...new Set(d.runden.flatMap((r) => r.regeln.flat()).map((x) => x.replace(/^nicht |: .*$/g, "")))]; assert.equal(d.runden.length, 3); for (const x of d.runden.flatMap((r) => r.regeln.flat())) assert.ok(bedingung(x, n).j >= 0); assert.throws(() => bedingung("gibt es nicht", ["a"])); });
test("Profil zaehlt nur Titel im Rangbereich und vergleicht mit der eigenen Gruppe", () => {
  const t = welt("gut"), q = [{ id: "x", regel: ["gut: oberstes Fünftel"], gegen: [] }]; assert.equal(profil(t, { profile: q, horizonte: [12] })[0].monate, 0);
  t.rang.fill(1500); const r = profil(t, { profile: q, horizonte: [12] })[0]; assert.ok(r.mittel > 0.4 && r.p < 0.01 && r.jahreVorn === r.jahre);
});
