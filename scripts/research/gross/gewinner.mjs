#!/usr/bin/env node
/* Grosssuche Berichte, Teil 6: Was stand in den Berichten, BEVOR sich Aktien vervielfachten? Forschung, nicht zertifiziert, beschreibend.
   Gewinner = mindestens verdoppelt in 12 bzw. verdreifacht in 24 Monaten. Je Merkmal: Wie oft traf es vor dem Anstieg zu, wie oft bei allen,
   und um welchen Faktor steigt die Trefferquote; getrennt fuer Starts 2010-2017 und ab 2018. Dazu die Akte einzelner Aktien.
   Gegenrechnung: dieselbe Quote fuer Verlierer (mindestens halbiert) und die mittlere Rendite; "ruhige" Merkmale zaehlen nur, wenn sie Gewinner
   haeufiger machen als Verlierer. Zweite Auswertung nur unter den schwankungsstaerksten Aktien (unterstes Fuenftel lowVol), weil fast jeder
   Vervielfacher dort steht und sonst nur die Schwankung gemessen wuerde.
   Aufruf: gewinner.mjs --tafel=<ordner> --out=<datei> [--titel=NVDA,PLTR,TSLA] [--rang=1000] */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { bedingungen, trifft } from "./suche.mjs";
const ID = createRequire(import.meta.url)("../../../core/identity.js");
export const GEWINNER = Object.freeze([{ id: "verdoppelt in 12 Monaten", j: 3, x: 1 }, { id: "verdreifacht in 24 Monaten", j: 4, x: 2 }]);
export function gewinner(t, rang = 1000, nurSchwankend = false) {
  const { K, monate, horizonte, spalten } = t.meta, H = horizonte.length, z = [], jv = spalten.indexOf("lowVol"); let o = 0;
  monate.forEach((m, e) => { for (let r = o; r < o + m.n; r++) if (t.rang[r] <= rang && (!nurSchwankend || t.P[r * K + jv] <= 0.2)) z.push([r, e]); o += m.n; });
  const B = bedingungen(t, z);
  return GEWINNER.map((g) => {
    const da = z.filter(([r]) => t.R[r * H + g.j] === t.R[r * H + g.j]), haelfte = (e) => (+monate[e].date.slice(0, 4) < 2018 ? 0 : 1), n = [0, 0], w = [0, 0], v = [0, 0], u = [0, 0], aktien = [new Set(), new Set()];
    for (const [r, e] of da) { const h = haelfte(e), x = t.R[r * H + g.j]; n[h]++; u[h] += x; if (x <= -0.5) v[h]++; if (x >= g.x) { w[h]++; aktien[h].add(t.S[r]); } }
    const zeilen = B.map((b) => {
      const m = [0, 0], q = [0, 0], l = [0, 0], s = [0, 0]; for (const [r, e] of da) if (trifft(t.P[r * K + b.j], b)) { const h = haelfte(e), x = t.R[r * H + g.j]; m[h]++; s[h] += x; if (x >= g.x) q[h]++; if (x <= -0.5) l[h]++; }
      const f = [0, 1].map((h) => (m[h] ? q[h] / m[h] / (w[h] / n[h]) : null)), fv = [0, 1].map((h) => (m[h] && v[h] ? l[h] / m[h] / (v[h] / n[h]) : null));
      return { merkmal: b.text, faktorBis2017: f[0], faktorAb2018: f[1], verliererBis2017: fv[0], verliererAb2018: fv[1], renditeMehr: [0, 1].map((h) => (m[h] ? s[h] / m[h] - u[h] / n[h] : null)), quoteBis2017: m[0] ? q[0] / m[0] : null, quoteAb2018: m[1] ? q[1] / m[1] : null, anteilGewinner: [q[0] / w[0], q[1] / w[1]], titelMonate: m };
    }).sort((a, b) => Math.min(b.faktorBis2017, b.faktorAb2018) - Math.min(a.faktorBis2017, a.faktorAb2018));
    return { gewinner: g.id, titelMonate: n, grundquote: [w[0] / n[0], w[1] / n[1]], verliererquote: [v[0] / n[0], v[1] / n[1]], verschiedeneAktien: aktien.map((x) => x.size), zeilen };
  });
}
/** Akte einer Aktie: je Monat die auffaelligen Merkmale (oberstes Zehntel) und die Zeit danach. */
export function akte(t, id) {
  const { K, spalten, stetig, flaggen, monate, horizonte, ids } = t.meta, H = horizonte.length, s = ids.findIndex((x) => x === id || x === ID.securityIdForTicker(id) || x.endsWith(":" + id)), aus = []; if (s < 0) return null; let o = 0;
  for (const m of monate) { for (let r = o; r < o + m.n; r++) if (t.S[r] === s) aus.push({ monat: m.date.slice(0, 7), oben: spalten.filter((k, j) => (flaggen.includes(k) ? t.P[r * K + j] === 1 : t.P[r * K + j] >= 0.9)), werte: Object.fromEntries(["umsatz", "umsatzSchub", "opDelta", "ersterGewinn", "gewinnWende"].map((k) => [k, stetig.includes(k) ? +t.roh[r * stetig.length + stetig.indexOf(k)].toFixed(3) : t.P[r * K + spalten.indexOf(k)]])), verdoppelt12: t.R[r * H + 3] >= 1, verdreifacht24: t.R[r * H + 4] >= 2 }); o += m.n; }
  return aus;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : d; }, t = lesen(arg("tafel")), g = gewinner(t, +arg("rang", 1000)), titel = arg("titel", "NVDA,PLTR,TSLA,AMD,APP,SMCI,META,NFLX,ENPH,CVNA").split(",");
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-grosssuche-gewinner-1", label: "Forschung, nicht zertifiziert", gewinner: g, schwankend: gewinner(t, +arg("rang", 1000), true), akten: Object.fromEntries(titel.map((x) => [x, akte(t, x)])) }));
  for (const x of g) console.log("GEWINNER " + JSON.stringify({ ...x, zeilen: x.zeilen.slice(0, 40) }));
}
