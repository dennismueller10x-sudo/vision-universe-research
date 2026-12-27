#!/usr/bin/env node
/* Auswertung der Textmesswerte auf Renditen (Forschung, nicht zertifiziert). Protokoll: BACKTEST.md. Markt, Kosten und Renditen wie
   Backtest 2.0, Stufe 2. Aufruf wie backtest2/merkmale.mjs, dazu --texte <ordner mit teil-*.json>. */
import fs from "node:fs";
import path from "node:path";
import { monthEnds, forwardReturn, priceFeatures, fundamentalFeatures, pctRank, loadInputs, parseArgs, UNIVERSE, HALF_SPLIT } from "../backtest2/merkmale.mjs";
import { sideBps } from "../backtest2/engine.mjs";
import { valueAt, bootstrapP } from "../backtest2/search.mjs";

export const MERKMALE = Object.freeze([["H1", "Wenig Textänderung, ganzer Bericht", "aehnlich", 1], ["H2", "Wenig Änderung im Lagebericht", "aehnlichMda", 1], ["H3", "Wenig Änderung im Risikoteil", "aehnlichRisiko", 1],
  ["H4", "Wenige neue Risikosätze", "neueRisiken", -1], ["H5", "Weniger belastende Wörter als im Vorjahr", "last", -1], ["H6", "Bericht wird nicht länger", "laenge", -1]]);
const MAX_ALTER = 456, isNum = (x) => typeof x === "number" && Number.isFinite(x), avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Juengster Bericht mit Vergleich, eingereicht VOR dem Stichtag und hoechstens 456 Tage alt. */
export function sichtbar(zeilen, date) {
  let r = null;
  for (const z of zeilen || []) if (z.e < date && (!r || z.e > r.e)) r = z;
  return r && isNum(r.aehnlich) && (Date.parse(date) - Date.parse(r.e)) / 864e5 <= MAX_ALTER ? r : null;
}
function depot(sel, prev) {
  const ids = new Set(sel.map((x) => x.s)), neu = [...ids].filter((x) => !prev.has(x)).length + [...prev].filter((x) => !ids.has(x)).length;
  return { ids, netto: avg(sel.map((x) => x.r)) - (neu / Math.max(1, sel.length)) * avg(sel.map((x) => sideBps(x.adv))) / 1e4 };
}
export function studie(m, zeilenOf, bundleOf, { from = 2010, universe = UNIVERSE, minFuenftel = 10 } = {}) {
  const ends = monthEnds(m.dates, from), monate = [], uni = [], deckung = [];
  const reihe = () => ({ oben: [], unten: [], basis: [], prev: new Set() }), M = Object.fromEntries(MERKMALE.map((x) => [x[0], reihe()])), Z = { ohne: reihe(), mit: reihe() }, W = { zweifel: [], schwaeche: [] };
  for (let e = 0; e + 1 < ends.length; e++) {
    const t = ends[e], date = m.dates[t], rows = []; let alle = 0;
    for (let s = 0; s < m.S; s++) {
      const i = s * m.T + t;
      if (!(m.rank[i] <= universe.maxRank && m.rc[i] >= universe.minPrice)) continue;
      const r = forwardReturn(m, s, t, ends[e + 1]); if (!isNum(r)) continue;
      alle++;
      const z = sichtbar(zeilenOf(s), date); if (z) rows.push({ s, r, adv: m.adv[i], rc: m.rc[i], z });
    }
    if (rows.length < 5 * minFuenftel) continue;
    monate.push(date); uni.push(avg(rows.map((x) => x.r))); deckung.push(rows.length / alle);
    const rang = {};
    for (const [k, , feld, ri] of MERKMALE) {
      const p = rang[k] = pctRank(rows.map((x) => (isNum(x.z[feld]) ? ri * x.z[feld] : null))), v = rows.map((x, j) => [x, p[j]]).filter((x) => isNum(x[1])).sort((a, b) => b[1] - a[1] || a[0].s - b[0].s), q = Math.floor(v.length / 5), R = M[k];
      if (q < minFuenftel) { R.oben.push(null); R.unten.push(null); R.basis.push(null); continue; }
      const d = depot(v.slice(0, q).map((x) => x[0]), R.prev); R.prev = d.ids;
      R.oben.push(d.netto); R.unten.push(avg(v.slice(-q).map((x) => x[0].r))); R.basis.push(avg(v.map((x) => x[0].r)));
    }
    const f = rows.map((x) => ({ ...(priceFeatures(m, x.s, t) || {}), ...(fundamentalFeatures(bundleOf(x.s), date, x.rc) || {}) })), teile = ["momentum12_1", "gpa", "buyback"].map((k) => pctRank(f.map((x) => (isNum(x[k]) ? x[k] : null))));
    const g = rows.map((x, j) => [x, teile.every((p) => isNum(p[j])) ? avg(teile.map((p) => p[j])) : null, rang.H1[j]]).filter((x) => isNum(x[1])).sort((a, b) => b[1] - a[1] || a[0].s - b[0].s), q = Math.floor(g.length / 5);
    for (const [k, liste] of [["ohne", g], ["mit", g.filter((x) => x[2] > 0.2)]]) { if (q < minFuenftel) { Z[k].oben.push(null); continue; } const d = depot(liste.slice(0, q).map((x) => x[0]), Z[k].prev); Z[k].prev = d.ids; Z[k].oben.push(d.netto); }
    for (const k of Object.keys(W)) { const a = rows.filter((x) => x.z[k]), b = rows.filter((x) => !x.z[k]); W[k].push(a.length >= 5 ? [avg(a.map((x) => x.r)), avg(b.map((x) => x.r)), a.length] : null); }
  }
  return { monate, uni, deckung, M, Z, W };
}
const pa = (v) => { const a = v.filter(isNum); return a.length ? Math.exp(a.reduce((s, r) => s + Math.log(Math.max(1e-6, 1 + r)), 0) / a.length * 12) - 1 : null; };
export function holm(ps) { const o = ps.map((p, i) => [p ?? 1, i]).sort((a, b) => a[0] - b[0]), out = []; let v = 0; o.forEach(([p, i], k) => { v = Math.max(v, Math.min(1, p * (ps.length - k))); out[i] = v; }); return out; }
/** Reihe a gegen Reihe b auf den gemeinsamen Monaten. */
export function gegen(a, b, monate) {
  const ix = monate.map((_, i) => i).filter((i) => isNum(a[i]) && isNum(b[i])), ab = (c) => { const k = ix.filter(c); return k.length ? pa(k.map((i) => a[i])) - pa(k.map((i) => b[i])) : null; }, jahr = (i) => +monate[i].slice(0, 4), jahre = [...new Set(ix.map(jahr))];
  return { monate: ix.length, rendite: pa(ix.map((i) => a[i])), basis: pa(ix.map((i) => b[i])), abstand: ab(() => true), haelfte1: ab((i) => jahr(i) < HALF_SPLIT), haelfte2: ab((i) => jahr(i) >= HALF_SPLIT), jahreVorn: jahre.filter((j) => ab((i) => jahr(i) === j) > 0).length, jahre: jahre.length, p: bootstrapP(ix.map((i) => a[i] - b[i]), 9999) };
}
export function auswerten(st, spy) {
  const zeilen = MERKMALE.map(([k, name]) => { const R = st.M[k]; return { id: k, name, ...gegen(R.oben, R.basis, st.monate), gegenSpy: gegen(R.oben, spy, st.monate).abstand, obenUnten: gegen(R.oben, R.unten, st.monate) }; });
  const h = holm(zeilen.map((z) => z.p));
  zeilen.forEach((z, i) => { z.pHolm = h[i]; z.bestanden = z.haelfte1 > 0 && z.haelfte2 > 0 && z.jahreVorn >= 0.6 * z.jahre && h[i] < 0.05; });
  const warn = Object.fromEntries(Object.entries(st.W).map(([k, w]) => [k, { ...gegen(w.map((x) => x?.[0]), w.map((x) => x?.[1]), st.monate), titel: avg(w.filter(Boolean).map((x) => x[2])) }]));
  return { von: st.monate[0], bis: st.monate.at(-1), monate: st.monate.length, deckung: avg(st.deckung), deckungErste: st.deckung[0], universum: pa(st.uni), spy: pa(spy), zeilen, z1: { mitGegenOhne: gegen(st.Z.mit.oben, st.Z.ohne.oben, st.monate), ohneGegenSpy: gegen(st.Z.ohne.oben, spy, st.monate) }, warnungen: warn };
}
async function main() {
  const a = parseArgs(process.argv), je = new Map();
  for (const f of fs.readdirSync(a.texte).filter((x) => /^teil-\d+\.json$/.test(x))) for (const [cik, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(a.texte, f), "utf8")).firmen)) je.set(cik, v.zeilen);
  if (je.size < 5000) throw new Error("Nur " + je.size + " Firmen mit Messwerten");
  const { m, bench, counts, diagnostics, bundleOf, cikOf } = loadInputs(a), st = studie(m, (s) => je.get(cikOf(s)), bundleOf);
  const ends = monthEnds(m.dates).map((t) => m.dates[t]), spy = st.monate.map((d) => valueAt(bench.SPY, ends[ends.indexOf(d) + 1]) / valueAt(bench.SPY, d) - 1);
  const res = { schema: "vu-berichte-textstudie-1", label: "Forschung, nicht zertifiziert", titel: counts, datenstand: diagnostics.dataFingerprint, firmenMitText: je.size, ...auswerten(st, spy) };
  fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, "textstudie.json"), JSON.stringify(res, null, 1));
  console.log("TEXTSTUDIE " + JSON.stringify(res));
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await main();
