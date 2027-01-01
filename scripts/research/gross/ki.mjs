#!/usr/bin/env node
/* Grosssuche Berichte, Teil 5: lernende Modelle ueber alle Merkmale der Tafel statt fester Wenn-dann-Regeln. Forschung, nicht zertifiziert.
   Protokoll: PROTOKOLL.md. Je Pruefjahr ab 2015 nur aus Monaten gelernt, deren Ergebnis vor Jahresbeginn feststand. Zwei Verfahren: lineare
   Gewichtung (Ridge) und Entscheidungsbaeume (Gradient Boosting, technical/ki-engine/gbm.mjs). Ziel: Rang der spaeteren Rendite im Monat.
   Aufruf: ki.mjs lauf --tafel=<ordner> --satz=alles|berichte|kurs --ziel=0..3 --schatten=0..n --out=<datei> | ki.mjs fazit --ein=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { ZIELE, partner, werte, tWert, blockP } from "./suche.mjs";
import { fitGBM, predict } from "../../technical/ki-engine/gbm.mjs";

export const AB = 2015, AUSWAHL = Object.freeze([["Zehntel", (n) => Math.round(n / 10)], ["Fünftel", (n) => Math.round(n / 5)], ["25 Titel", () => 25]]);
const KURS = ["momentum12_1", "rs6", "high52", "sma200", "reversal1m", "lowVol", "size", "rs1", "rs3", "preis2j", "umsatzStoss", "tief3j", "hoch3j", "ruhe", "spyTrend", "breite"], ok = (x) => x === x, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Merkmalssatz: alles, nur Berichte und Zahlen (ohne jeden Kurs), nur Kurs und Muster. Fertige Mischsignale bleiben aussen vor. */
export function satz(meta, name) {
  const kurs = (k) => KURS.includes(k) || k.startsWith("M_"), misch = (k) => k.startsWith("combo_") || k === "quantApprox", mitKurs = (k) => ["earningsYield", "fcfYield", "bookToPrice", "geschaeftVorKurs1", "geschaeftVorKurs2", "reaktion", "D1", "D2", "D3"].includes(k);
  return meta.spalten.map((k, j) => [k, j]).filter(([k]) => !misch(k) && (name === "alles" || (name === "kurs" ? kurs(k) : !kurs(k) && !mitKurs(k))));
}
export function ridge(X, y, lambda = 0.02) {
  const n = X.length, p = X[0].length, A = Array.from({ length: p }, () => new Float64Array(p + 1)), my = av(y);
  for (let r = 0; r < n; r++) { const x = X[r], w = y[r] - my; for (let i = 0; i < p; i++) { const a = ok(x[i]) ? x[i] - 0.5 : 0; if (!a) continue; const Z = A[i]; for (let j = i; j < p; j++) if (ok(x[j])) Z[j] += a * (x[j] - 0.5); Z[p] += a * w; } }
  for (let i = 0; i < p; i++) { for (let j = 0; j < i; j++) A[i][j] = A[j][i]; }
  for (let i = 0; i < p; i++) A[i][i] += lambda * n;
  for (let i = 0; i < p; i++) { const d = A[i][i]; for (let j = i; j <= p; j++) A[i][j] /= d; for (let k = 0; k < p; k++) if (k !== i) { const f = A[k][i]; if (f) for (let j = i; j <= p; j++) A[k][j] -= f * A[i][j]; } }
  const b = A.map((z) => z[p]); return { b, sage: (x) => { let s = my; for (let i = 0; i < p; i++) if (ok(x[i])) s += b[i] * (x[i] - 0.5); return s; } };
}
export function lauf(t, { name, ziel, schatten = 0, rang = 1000, baeume = 150, ab = AB }) {
  const y = ZIELE[ziel], { K, monate } = t.meta, F = satz(t.meta, name), alle = [], p = partner(t, schatten, rang), H = t.meta.horizonte.length; let z = 0;
  monate.forEach((x, e) => { for (let r = z; r < z + x.n; r++) if (t.rang[r] <= rang) alle.push([r, e]); z += x.n; });
  const V = werte(t, alle, y, p), X = alle.map(([r]) => Float32Array.from(F, ([, j]) => t.P[r * K + j])), Y = new Float32Array(alle.length).fill(NaN), jeMonat = new Map();
  alle.forEach(([, e], i) => { (jeMonat.get(e) || jeMonat.set(e, []).get(e)).push(i); });
  for (const ix of jeMonat.values()) { const g = ix.filter((i) => ok(V[i])).sort((a, b) => V[a] - V[b]); g.forEach((i, k) => { Y[i] = (k + 0.5) / g.length; }); }
  const jahr = (e) => +monate[e].date.slice(0, 4), jahre = [...new Set(monate.map((_, e) => jahr(e)))].filter((j) => j >= ab), reihen = Object.fromEntries(["linear", "baeume", "beide"].flatMap((v) => AUSWAHL.map(([a]) => [v + " · " + a, []]))), wichtig = new Map();
  for (const j of jahre) {
    const erster = monate.findIndex((_, e) => jahr(e) === j), lern = alle.map((_, i) => i).filter((i) => alle[i][1] + y.h <= erster && ok(Y[i])); if (lern.length < 5000 && baeume === 150) continue;
    const LX = lern.map((i) => X[i]), LY = lern.map((i) => Y[i]), a = ridge(LX, LY), b = fitGBM(LX, LY, { trees: baeume, depth: 4, lr: 0.05, seed: j });
    b.gain.forEach((g, k) => wichtig.set(F[k][0], (wichtig.get(F[k][0]) || 0) + g / b.gain.reduce((x, q) => x + q, 0) / jahre.length));
    for (const [e, ix] of jeMonat) if (jahr(e) === j) {
      const g = ix.filter((i) => ok(V[i])); if (g.length < 100) continue;
      const rg = (f) => { const s = g.map((i) => [f(X[i]), i]).sort((u, w) => u[0] - w[0]), m = new Map(); s.forEach(([, i], k) => m.set(i, k / s.length)); return m; }, A = rg(a.sage), B = rg((x) => predict(b, x)), S = { linear: A, baeume: B, beide: new Map(g.map((i) => [i, A.get(i) + B.get(i)])) };
      for (const [v, m] of Object.entries(S)) for (const [w, n] of AUSWAHL) { const top = [...g].sort((u, q) => m.get(q) - m.get(u) || u - q).slice(0, n(g.length)); reihen[v + " · " + w].push({ monat: monate[e].date, vorsprung: av(top.map((i) => V[i])), rendite: av(top.map((i) => t.R[p[alle[i][0]] * H + y.j])), kosten: av(top.map((i) => 2 * t.bps[alle[i][0]] / 1e4)), spy: monate[e].spy[y.j] }); }
    }
  }
  return { schema: "vu-grosssuche-ki-lauf-1", label: "Forschung, nicht zertifiziert", satz: name, ziel, h: y.h, schatten, merkmale: F.length, wichtig: [...wichtig].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, g]) => [k, +g.toFixed(4)]), reihen };
}
export function fazit(laeufe) {
  const echt = laeufe.filter((l) => !l.schatten), zeilen = echt.flatMap((l) => Object.entries(l.reihen).map(([v, r]) => {
    const n = r.map((x) => x.vorsprung - x.kosten), j = [...new Set(r.map((x) => x.monat.slice(0, 4)))], jv = j.filter((q) => av(n.filter((_, i) => r[i].monat.startsWith(q))) > 0).length, x = tWert(n, l.h), s = laeufe.filter((q) => q.schatten && q.satz === l.satz && q.ziel === l.ziel).map((q) => tWert(q.reihen[v].map((w) => w.vorsprung - w.kosten), l.h).mittel);
    const gs = r.filter((w) => w.spy !== null); return { satz: l.satz, ziel: ZIELE[l.ziel].id, verfahren: v, vorsprungJeZeitraum: x.mittel, t: x.t, p: blockP(n, l.h), jahreVorn: jv, jahre: j.length, gegenSpy: av(gs.map((w) => w.rendite - w.kosten - w.spy)), schatten: s, jeJahr: Object.fromEntries(j.map((q) => [q, +av(n.filter((_, i) => r[i].monat.startsWith(q))).toFixed(4)])) };
  }));
  const o = zeilen.map((z, i) => [z.p ?? 1, i]).sort((a, b) => a[0] - b[0]); let v = 0; o.forEach(([p, i], k) => { v = Math.max(v, Math.min(1, p * (zeilen.length - k))); zeilen[i].pHolm = v; });
  for (const z of zeilen) z.bestanden = z.vorsprungJeZeitraum > 0 && z.jahreVorn >= 0.6 * z.jahre && z.pHolm < 0.05;
  return { schema: "vu-grosssuche-ki-1", label: "Forschung, nicht zertifiziert", versuche: zeilen.length, zeilen: zeilen.sort((a, b) => b.t - a.t), wichtig: Object.fromEntries(echt.map((l) => [l.satz + " · " + ZIELE[l.ziel].id, l.wichtig.slice(0, 12)])) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : d; };
  if (process.argv[2] === "lauf") { const r = lauf(lesen(arg("tafel")), { name: arg("satz"), ziel: +arg("ziel"), schatten: +arg("schatten", 0) }); fs.writeFileSync(arg("out"), JSON.stringify(r)); }
  else if (process.argv[2] === "fazit") { const d = arg("ein"), r = fazit(fs.readdirSync(d, { recursive: true }).filter((f) => /ki-[\w-]+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8")))); fs.writeFileSync(arg("out"), JSON.stringify(r, null, 1)); console.log("KI " + JSON.stringify(r)); }
  else { console.error("lauf oder fazit"); process.exit(2); }
}
