#!/usr/bin/env node
/* Technical KI-Engine, Stufe 2 (Owner 30.11.2026; Forschung, nicht zertifiziert). Läuft nur im Actions-Lauf (research.yml, Modus elliott-ki2):
   Tagesbalken mit Volumen (R2-Historie), delistete Titel (V13) und Fundamentaldaten wie erstmals eingereicht (SEC companyfacts),
   über die Lader von Backtest 2.0 (scripts/research/backtest2/data.mjs, merkmale.mjs).
   Jeden Monatsultimo: Universum = 1.000 liquideste Titel ≥ 5 $ (wie Backtest 2.0). Merkmale je Titel als Perzentil im Querschnitt:
   Kurs (Momentum 12-1, 6 und 3 Monate, Nähe 52-Wochen-Hoch, 50/200-Tage-Linie, Trendvorlage, Schwankung, ATR, Umkehr 1 Monat),
   Volumen (relatives Volumen 20/100 Tage, Volumen an Auf- zu Abtagen 50 Tage), Fundamentaldaten (Bruttogewinn je Bilanzsumme,
   Rückkäufe, Eigenkapitalrendite, Margen, Umsatz- und Gewinnwachstum, Bewertung, Accruals, Bilanzwachstum, Größe).
   Modell: Gradient Boosting (gbm.mjs, fester Startwert), Ziel = Rang der Rendite des Folgemonats, walk-forward je Prüfjahr nur aus
   Monaten, deren Ergebnis vor Jahresbeginn bekannt war; die letzten --sperre Monate gesperrt.
   Depot: --top Titel gleich gewichtet, Haltepuffer (gehaltene Titel bleiben, solange sie unter den besten --puffer liegen), Handel zur
   Eröffnung nach dem Ultimo, Kosten je Seite nach Umsatz (engine.mjs#sideBps). Vergleich: SPY, QQQ, RSP (Gesamtrendite),
   Universum gleich gewichtet und die feste Hypothese aus Backtest 2.0 (Momentum + Bruttogewinn/Bilanz + Rückkäufe, gleiche Depotregel).
   Aufruf: node scripts/technical/ki-engine/stufe2.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { loadInputs, parseArgs, monthEnds, priceFeatures, fundamentalFeatures, forwardReturn, pctRank } from "../../research/backtest2/merkmale.mjs";
import { sideBps } from "../../research/backtest2/engine.mjs";
import { valueAt } from "../../research/backtest2/search.mjs";
import { fitGBM, predict } from "./gbm.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PIT = require(path.join(ROOT, "quant/engines/pit-fundamental-history.js"));
const a = parseArgs(process.argv.filter((x, i, A) => !["--top", "--puffer", "--sperre", "--trees", "--ziel", "--merkmale"].includes(x) && !["--top", "--puffer", "--sperre", "--trees", "--ziel", "--merkmale"].includes(A[i - 1])));
const opt = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const TOP = +opt("top", 20), BUF = +opt("puffer", 40), SPERRE = +opt("sperre", 12), TREES = +opt("trees", 150), ZIEL = opt("ziel", "rendite"), MERK = opt("merkmale", "alle");
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const log = (...x) => console.error(new Date().toISOString().slice(11, 19), ...x);

const PRICE = ["momentum12_1", "rs6", "rs3", "high52", "sma200", "d50", "trend", "lowVol", "atrPct", "reversal1m", "brk50"];
const VOLUME = ["relVol", "upDownVol"];
const FUND = ["gpa", "buyback", "roe", "grossMargin", "netMargin", "fcfMargin", "revenueGrowthYoy", "revenueCagr3y", "earningsGrowth", "earningsYield", "fcfYield", "bookToPrice", "accrualsLow", "assetGrowthLow", "equityToAssets", "logSize"];
const FEAT = MERK === "kurs" ? [...PRICE, ...VOLUME] : MERK === "ohne-volumen" ? [...PRICE, ...FUND] : [...PRICE, ...VOLUME, ...FUND];

function extra(m, s, t) {
  const T = m.T, base = s * T, idx = [];
  for (let k = t; k >= 0 && idx.length < 101; k--) if (m.c[base + k] > 0) idx.push(k);
  if (idx.length < 101) return {};
  const c = (j) => m.c[base + idx[j]], v = (j) => m.v[base + idx[j]] || 0;
  let v20 = 0, v100 = 0, up = 0, dn = 0, hi = 0;
  for (let j = 0; j < 100; j++) { v100 += v(j); if (j < 20) v20 += v(j); if (j < 50) { if (c(j) > c(j + 1)) up += v(j); else dn += v(j); } if (j >= 5 && j < 55) hi = Math.max(hi, m.h[base + idx[j]]); }
  const s50 = m.sma50[base + t], s200 = m.sma200[base + t];
  let s200p = NaN; for (let k = t - 21; k >= 0; k--) if (m.sma200[base + k] > 0) { s200p = m.sma200[base + k]; break; }
  return {
    rs3: c(0) / c(63) - 1, d50: s50 > 0 ? c(0) / s50 - 1 : null, atrPct: m.atr20[base + t] > 0 ? m.atr20[base + t] / c(0) : null,
    trend: s50 > 0 && s200 > 0 ? (c(0) > s50) + (s50 > s200) + (s200 > s200p) : null, brk50: hi > 0 ? c(0) / hi - 1 : null,
    relVol: v100 > 0 ? (v20 / 20) / (v100 / 100) : null, upDownVol: dn > 0 ? up / dn : null,
  };
}

const { m, bench, counts, diagnostics, bundleOf } = loadInputs(a);
const ends = monthEnds(m.dates, 2009);
log("Markt geladen", JSON.stringify(counts));
/* Merkmale und Ziel je Monat */
const MONTHS = [];
for (let e = 0; e + 1 < ends.length; e++) {
  const t = ends[e], tn = ends[e + 1], date = m.dates[t], rows = [];
  for (let s = 0; s < m.S; s++) {
    const i = s * m.T + t; if (!(m.rank[i] <= 1000 && m.rc[i] >= 5)) continue;
    const r = forwardReturn(m, s, t, tn); if (!isNum(r)) continue;
    const pf = priceFeatures(m, s, t); if (!pf) continue;
    const b = bundleOf(s), ff = fundamentalFeatures(b, date, m.rc[i]) || {};
    let eg = null; if (b) { const ch = PIT.changeOver(b, "net_income", new Date(Date.parse(date) - 864e5).toISOString().slice(0, 10), 1); eg = isNum(ch) ? Math.max(-3, Math.min(3, ch)) : null; }
    rows.push({ s, r, adv: m.adv[i], vol: -pf.lowVol, ...pf, ...extra(m, s, t), ...ff, earningsGrowth: eg, logSize: isNum(ff.size) && ff.size > 0 ? Math.log(ff.size) : null });
  }
  if (rows.length < 100) continue;
  const P = Object.fromEntries(FEAT.map((k) => [k, pctRank(rows.map((x) => (isNum(x[k]) ? x[k] : null)))]));
  const yv = pctRank(rows.map((x) => (ZIEL === "risiko" ? x.r / Math.max(0.1, x.vol || 0.3) : x.r)));
  const combo = rows.map((_, j) => (["momentum12_1", "gpa", "buyback"].every((k) => isNum(P[k]?.[j])) ? (P.momentum12_1[j] + P.gpa[j] + P.buyback[j]) / 3 : null));
  MONTHS.push({ t, tn, date, rows: rows.map((x, j) => ({ s: x.s, r: x.r, adv: x.adv, y: yv[j], combo: combo[j], X: Float32Array.from(FEAT.map((k) => (isNum(P[k][j]) ? P[k][j] : NaN))) })) });
}
log("Monate", MONTHS.length, "Merkmale", FEAT.length);

/* Walk-forward: je Prüfjahr ein Modell aus allen Monaten, deren Ergebnis vor Jahresbeginn bekannt war; der gesperrte Zeitraum
   wird vom Modell bewertet, das bis zum Sperrbeginn gelernt hat. */
const lockIdx = MONTHS.length - SPERRE, gain = new Float64Array(FEAT.length);
const segs = [];
for (const yr of [...new Set(MONTHS.map((x) => x.date.slice(0, 4)))].filter((y) => y >= "2014")) {
  const first = MONTHS.findIndex((x) => x.date.slice(0, 4) === yr); if (first >= lockIdx) break;
  let end = MONTHS.findIndex((x) => x.date.slice(0, 4) > yr); if (end < 0 || end > lockIdx) end = lockIdx;
  segs.push([first, end, yr]);
}
segs.push([lockIdx, MONTHS.length, "gesperrt"]);
for (const [first, end, yr] of segs) {
  const tStart = MONTHS[first].t, R = [], Y = [];
  for (const mo of MONTHS) { if (mo.tn > tStart) break; for (const r of mo.rows) { R.push(r.X); Y.push(r.y); } }
  const mdl = fitGBM(R, Y, { trees: TREES, seed: 20261130 + first });
  if (yr !== "gesperrt") mdl.gain.forEach((g, k) => (gain[k] += g));
  for (let i = first; i < end; i++) for (const r of MONTHS[i].rows) r.score = predict(mdl, r.X);
  log("Abschnitt", yr, "gelernt aus", R.length);
}

/* Depot mit Haltepuffer */
function depot(key, from, to) {
  let eq = 1, peak = 1, mdd = 0, held = new Set(), turn = 0, n = 0; const byYear = {}, monthly = [];
  for (let i = from; i < to; i++) {
    const mo = MONTHS[i], rows = mo.rows.filter((r) => isNum(r[key])).sort((p, q) => q[key] - p[key]); if (rows.length < BUF) { monthly.push(null); continue; }
    const rankOf = new Map(rows.map((r, j) => [r.s, j])), keep = [...held].filter((s) => rankOf.has(s) && rankOf.get(s) < BUF), pick = new Set(keep);
    for (const r of rows) { if (pick.size >= TOP) break; pick.add(r.s); }
    const by = new Map(mo.rows.map((r) => [r.s, r]));
    let chg = 0, bps = 0; pick.forEach((s) => { if (!held.has(s)) { chg++; bps += sideBps(by.get(s).adv); } }); held.forEach((s) => { if (!pick.has(s)) { chg++; bps += sideBps(by.get(s)?.adv || 0); } });
    let r = 0; pick.forEach((s) => (r += by.get(s).r)); r = r / pick.size - bps / 1e4 / pick.size;
    held = pick; turn += chg / (2 * TOP); n++;
    eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); monthly.push(r);
    const y = mo.date.slice(0, 4); byYear[y] = (byYear[y] ?? 1) * (1 + r);
  }
  return summary(eq, mdd, byYear, n, monthly, turn);
}
function summary(eq, mdd, byYear, n, monthly, turn) { return { cagr: +((Math.pow(eq, 12 / Math.max(1, n)) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), umschlagJeMonat: turn != null ? +((turn / Math.max(1, n)) * 100).toFixed(0) : undefined, jahre: Object.fromEntries(Object.entries(byYear).map(([y, v]) => [y, +((v - 1) * 100).toFixed(1)])), monthly }; }
function ew(from, to) { let eq = 1, peak = 1, mdd = 0, n = 0; const by = {}, mon = []; for (let i = from; i < to; i++) { const rs = MONTHS[i].rows; const r = rs.reduce((p, x) => p + x.r, 0) / rs.length; eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); n++; mon.push(r); const y = MONTHS[i].date.slice(0, 4); by[y] = (by[y] ?? 1) * (1 + r); } return summary(eq, mdd, by, n, mon, null); }
function bm(sym, from, to) { let eq = 1, peak = 1, mdd = 0, n = 0; const by = {}, mon = []; for (let i = from; i < to; i++) { const d0 = m.dates[MONTHS[i].t], d1 = m.dates[MONTHS[i].tn], r = valueAt(bench[sym], d1) / valueAt(bench[sym], d0) - 1; if (!isNum(r)) continue; eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); n++; mon.push(r); const y = MONTHS[i].date.slice(0, 4); by[y] = (by[y] ?? 1) * (1 + r); } return summary(eq, mdd, by, n, mon, null); }
const t0 = MONTHS.findIndex((x) => x.date >= "2014-01-01");
function span(from, to) {
  const res = { modell: depot("score", from, to), hypotheseMomentumGpaRueckkauf: depot("combo", from, to), universum: ew(from, to), SPY: bm("SPY", from, to), QQQ: bm("QQQ", from, to), RSP: bm("RSP", from, to) };
  const spy = res.SPY.jahre; for (const k of ["modell", "hypotheseMomentumGpaRueckkauf"]) res[k].jahreVorSpy = Object.entries(res[k].jahre).filter(([y, v]) => v > (spy[y] ?? Infinity)).length + "/" + Object.keys(res[k].jahre).length;
  // Monatliche Überrendite des Modells gegen SPY: t-Wert (grob, ohne Korrektur für Mehrfachtests)
  const ex = res.modell.monthly.map((r, i) => (isNum(r) && isNum(res.SPY.monthly[i]) ? r - res.SPY.monthly[i] : null)).filter(isNum), mu = ex.reduce((p, x) => p + x, 0) / ex.length, sd = Math.sqrt(ex.reduce((p, x) => p + (x - mu) ** 2, 0) / (ex.length - 1));
  res.modell.tGegenSpy = +(mu / (sd / Math.sqrt(ex.length))).toFixed(2);
  for (const v of Object.values(res)) delete v.monthly;
  return res;
}
/* Zehntel der Modellbewertung (Prüfjahre): mittlere Monatsrendite über dem Monatsmittel */
const dec = Array.from({ length: 10 }, () => [0, 0]);
for (let i = t0; i < lockIdx; i++) { const rs = MONTHS[i].rows.filter((r) => isNum(r.score)).sort((p, q) => p.score - q.score), mu = rs.reduce((p, x) => p + x.r, 0) / rs.length; rs.forEach((r, j) => { const d = dec[Math.min(9, Math.floor((j / rs.length) * 10))]; d[0] += r.r - mu; d[1]++; }); }
const out = {
  schema: "vu-technical-ki-stufe2-1", label: "Forschung, nicht zertifiziert", generatedAt: new Date().toISOString(), daten: counts, fingerabdruck: diagnostics.dataFingerprint,
  params: { merkmale: FEAT, ziel: ZIEL, top: TOP, puffer: BUF, baeume: TREES, pruefAb: MONTHS[t0]?.date, gesperrtAb: MONTHS[lockIdx]?.date, monate: MONTHS.length },
  zehntelMonatsUeberrenditeProzent: dec.map(([s, n]) => +((s / Math.max(1, n)) * 100).toFixed(2)),
  pruefjahre: span(t0, lockIdx), gesperrt: span(lockIdx, MONTHS.length),
  merkmalsGewicht: FEAT.map((k, i) => [k, +((gain[i] / gain.reduce((p, q) => p + q, 0)) * 100).toFixed(1)]).sort((p, q) => q[1] - p[1]),
};
fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, "ki-stufe2.json"), JSON.stringify(out, null, 1));
const brief = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [v.cagr, v.maxVerlust, v.jahreVorSpy ?? "", v.tGegenSpy ?? "", v.umschlagJeMonat ?? ""]]));
console.log(JSON.stringify({ params: { ...out.params, merkmale: FEAT.length }, zehntel: out.zehntelMonatsUeberrenditeProzent, pruefjahre: brief(out.pruefjahre), gesperrt: brief(out.gesperrt), jahreModell: out.pruefjahre.modell.jahre, jahreSpy: out.pruefjahre.SPY.jahre, gewicht: out.merkmalsGewicht.slice(0, 12) }));
