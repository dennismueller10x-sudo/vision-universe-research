#!/usr/bin/env node
/* Dominoeffekt: laufen Zulieferer ihren Grosskunden im Folgemonat nach? (Forschung, nicht zertifiziert). Protokoll: DOMINO.md.
   Markt, Kosten und Renditen wie Backtest 2.0, Stufe 2. Aufruf wie backtest2/merkmale.mjs, dazu --texte <ordner mit teil-*.json aus phase=kunden>. */
import fs from "node:fs";
import path from "node:path";
import { monthEnds, forwardReturn, loadInputs, parseArgs, HALF_SPLIT } from "../backtest2/merkmale.mjs";
import { sideBps } from "../backtest2/engine.mjs";
import { valueAt } from "../backtest2/search.mjs";
import { holm, gegen } from "./textstudie.mjs";
import { verzeichnis, kunden } from "./kunden.mjs";

export const REGELN = Object.freeze([["D1", "Großkunden stiegen im letzten Monat"], ["D2", "Großkunden stiegen in den letzten drei Monaten"], ["D3", "Großkunden liefen im letzten Monat besser als der Zulieferer"]]);
export const GRENZEN = Object.freeze({ maxRank: 2000, minPrice: 5, minFuenftel: 10, maxAlter: 456 });
const isNum = (x) => typeof x === "number" && Number.isFinite(x), avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Juengster Bericht vor dem Stichtag, hoechstens 456 Tage alt. zeilen: [{e, k: [[cik, Prozent]]}] */
export function sichtbar(zeilen, date) {
  let r = null;
  for (const z of zeilen || []) if (z.e < date && (!r || z.e > r.e)) r = z;
  return r && (Date.parse(date) - Date.parse(r.e)) / 864e5 <= GRENZEN.maxAlter ? r : null;
}
/** Kursrendite zwischen zwei Schlusstagen; null, wenn einer der beiden Schluesse fehlt. */
export const rueck = (m, s, t0, t1) => { const a = m.c[s * m.T + t0], b = m.c[s * m.T + t1]; return a > 0 && b > 0 ? b / a - 1 : null; };
function depot(sel, prev) {
  const ids = new Set(sel.map((x) => x.s)), neu = [...ids].filter((x) => !prev.has(x)).length + [...prev].filter((x) => !ids.has(x)).length;
  return { ids, netto: avg(sel.map((x) => x.r)) - (neu / Math.max(1, sel.length)) * avg(sel.map((x) => sideBps(x.adv))) / 1e4 };
}
/** titelOf: cik → [Titelindex] (mehrere Aktiengattungen: die am Stichtag meistgehandelte). */
export function studie(m, zeilenOf, titelOf, { from = 2010, g = GRENZEN } = {}) {
  const ends = monthEnds(m.dates, from - 1), R = Object.fromEntries(REGELN.map(([k]) => [k, { oben: [], unten: [], basis: [], gross: [], klein: [], prev: new Set() }])), monate = [], zahl = [];
  for (let e = 3; e + 1 < ends.length; e++) {
    const t = ends[e], date = m.dates[t]; if (+date.slice(0, 4) < from) continue;
    const kurs = new Map(), kunde = (cik) => {
      if (!kurs.has(cik)) { let best = null; for (const s of titelOf(cik) || []) if (m.c[s * m.T + t] > 0 && (best === null || m.adv[s * m.T + t] > m.adv[best * m.T + t])) best = s; kurs.set(cik, best === null ? null : { r1: rueck(m, best, ends[e - 1], t), r3: rueck(m, best, ends[e - 3], t) }); }
      return kurs.get(cik);
    };
    const rows = [];
    for (let s = 0; s < m.S; s++) {
      const i = s * m.T + t;
      if (!(m.rank[i] <= g.maxRank && m.rc[i] >= g.minPrice)) continue;
      const z = sichtbar(zeilenOf(s), date); if (!z?.k.length) continue;
      const K = z.k.map(([c]) => kunde(c)).filter(Boolean), r1 = avg(K.map((x) => x.r1).filter(isNum)), r3 = avg(K.map((x) => x.r3).filter(isNum)), eig = rueck(m, s, ends[e - 1], t);
      if (r1 === null) continue;
      const r = forwardReturn(m, s, t, ends[e + 1]); if (!isNum(r)) continue;
      rows.push({ s, r, adv: m.adv[i], rank: m.rank[i], D1: r1, D2: r3, D3: isNum(eig) ? r1 - eig : null });
    }
    if (rows.length < 5 * g.minFuenftel) continue;
    monate.push(date); zahl.push(rows.length);
    for (const [k] of REGELN) {
      const v = rows.filter((x) => isNum(x[k])).sort((a, b) => b[k] - a[k] || a.s - b.s), q = Math.floor(v.length / 5), O = R[k];
      if (q < g.minFuenftel) { for (const f of ["oben", "unten", "basis", "gross", "klein"]) O[f].push(null); continue; }
      const d = depot(v.slice(0, q), O.prev); O.prev = d.ids;
      O.oben.push(d.netto); O.unten.push(avg(v.slice(-q).map((x) => x.r))); O.basis.push(avg(v.map((x) => x.r)));
      /* Zusatz: Abstand oberes minus unteres Fuenftel getrennt nach grossen (Rang bis 1.000) und kleineren Titeln, ohne Kosten. */
      for (const [f, c] of [["gross", (x) => x.rank <= 1000], ["klein", (x) => x.rank > 1000]]) { const w = v.filter(c), n = Math.floor(w.length / 5); O[f].push(n >= 5 ? avg(w.slice(0, n).map((x) => x.r)) - avg(w.slice(-n).map((x) => x.r)) : null); }
    }
  }
  return { monate, zahl, R };
}
const pj = (v) => { const a = v.filter(isNum); return a.length ? { proMonat: avg(a), monate: a.length } : null; };
export function auswerten(st, spy) {
  const zeilen = REGELN.map(([id, name]) => { const O = st.R[id]; return { id, name, ...gegen(O.oben, O.basis, st.monate), gegenSpy: gegen(O.oben, spy, st.monate).abstand, obenUnten: gegen(O.oben, O.unten, st.monate), obenUntenGross: pj(O.gross), obenUntenKlein: pj(O.klein) }; });
  const h = holm(zeilen.map((z) => z.p));
  zeilen.forEach((z, i) => { z.pHolm = h[i]; z.bestanden = z.haelfte1 > 0 && z.haelfte2 > 0 && z.jahreVorn >= 0.6 * z.jahre && h[i] < 0.05; });
  return { von: st.monate[0], bis: st.monate.at(-1), monate: st.monate.length, trennjahr: HALF_SPLIT, zulieferer: avg(st.zahl), zuliefererErste: st.zahl[0], spy: gegen(spy, spy, st.monate).rendite, zeilen };
}
async function main() {
  const a = parseArgs(process.argv), firmen = new Map();
  for (const f of fs.readdirSync(a.texte).filter((x) => /^teil-\d+\.json$/.test(x))) { const j = JSON.parse(fs.readFileSync(path.join(a.texte, f), "utf8")); if (j.schema !== "vu-berichte-kunden-1") throw new Error("Falsche Ablage: " + j.schema); for (const [cik, v] of Object.entries(j.firmen)) firmen.set(cik, v); }
  if (firmen.size < 5000) throw new Error("Nur " + firmen.size + " Firmen mit Berichten");
  const V = verzeichnis([...firmen].map(([cik, v]) => ({ cik, namen: v.namen })), new Set(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "alltagswoerter.json"), "utf8"))));
  const je = new Map(), haeufig = new Map(); let berichte = 0, mit = 0, paare = 0;
  for (const [cik, v] of firmen) je.set(cik, v.zeilen.map((z) => { const k = kunden(z.k, V, cik); berichte++; if (k.length) mit++; paare += k.length; for (const [c] of k) haeufig.set(c, (haeufig.get(c) || 0) + 1); return { e: z.e, k }; }));
  const { m, bench, counts, diagnostics, cikOf } = loadInputs(a), titel = new Map();
  for (let s = 0; s < m.S; s++) { const c = cikOf(s); if (c) (titel.get(c) || titel.set(c, []).get(c)).push(s); }
  const st = studie(m, (s) => je.get(cikOf(s)), (c) => titel.get(c)), ends = monthEnds(m.dates).map((t) => m.dates[t]), spy = st.monate.map((d) => valueAt(bench.SPY, ends[ends.indexOf(d) + 1]) / valueAt(bench.SPY, d) - 1);
  const top = [...haeufig].sort((x, y) => y[1] - x[1]).slice(0, 40).map(([c, n]) => [firmen.get(c)?.namen[0], n]);
  const res = { schema: "vu-berichte-domino-1", label: "Forschung, nicht zertifiziert", titel: counts, datenstand: diagnostics.dataFingerprint, berichte, berichteMitKunden: mit, verbindungen: paare, haeufigsteKunden: top, ...auswerten(st, spy) };
  fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, "domino.json"), JSON.stringify(res, null, 1));
  console.log("DOMINO " + JSON.stringify(res));
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await main();
