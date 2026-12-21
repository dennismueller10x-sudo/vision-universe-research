#!/usr/bin/env node
/* Technical KI-Engine – Forschung (Owner 30.11.2026; Forschung, nicht zertifiziert).
   Ein lernendes Modell (Gradient Boosting, reines Node ohne Abhängigkeiten) bewertet jede Aktie jede Woche aus allen Merkmalen,
   die die Wochenschlüsse hergeben: Durchschnittslinien (10/20/30/40 Wochen) mit Abstand und Steigung, RSI, MACD, Stochastik,
   Bollinger, Schwankung, Abstand zu Hochs und Tiefs, Relative Stärke im Querschnitt, Zonenquellen unter dem Kurs
   (Unterstützung aus Wendepunkten, Linien, altes Hoch, runde Marke) und die Marktlage (SPY).
   Ziel: Rang der Rendite der nächsten --horizont Wochen im Querschnitt. Walk-forward: für jedes Prüfjahr nur aus Wochen gelernt,
   deren Ziel vor dem Jahresbeginn bekannt war; die letzten --sperre Wochen sind gesperrt (nur Endkontrolle).
   Messung: (1) Ergebnis je Zehntel der Bewertung (Überrendite zum Median, Anteil positiv), (2) Musterdepot: alle --hold Wochen
   die --top besten Mitglieder des Universums zum Zeitpunkt, gleich gewichtet, Kosten --cost je Seite, gegen SPY, QQQ, das
   gleich gewichtete Universum und „nur Relative Stärke“ (dieselbe Regel mit der 52-Wochen-Rendite statt des Modells).
   Schreibt nur nach --out.
   Aufruf: node scripts/technical/ki-engine/research.mjs --out DIR [--pit scripts/technical/elliott-topdown/data/sp500-pit.csv]
           [--index NDX] [--extra-dir DIR] [--from 2005-01-01] [--horizont 13] [--top 20] [--hold 4] [--cost 0.001] [--sperre 52] */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { rng } from "./gbm.mjs";

import { ELLIOTT_FEAT } from "./elliott-merkmale.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const req = createRequire(import.meta.url);
const ID = req(join(ROOT, "core/identity.js"));   // ADR-001
const D = join(ROOT, "quant/data/market/discover-series-long");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out", null); if (!OUT) { console.error("--out fehlt"); process.exit(2); }
const FROM = arg("from", "2005-01-01"), H = Number(arg("horizont", 13)), TOP = Number(arg("top", 20)), HOLD = Number(arg("hold", 4));
const COST = Number(arg("cost", 0.001)), SPERRE = Number(arg("sperre", 52)), TREES = Number(arg("trees", 120)), DEPTH = Number(arg("depth", 4));
/* --elliott-dir DIR (Owner 21.12.2026): Elliott-Geometrie aus elliott-merkmale.mjs als zusätzliche Merkmale (Wert der letzten Zählung bis
   zu dieser Woche, höchstens 4 Wochen alt); --nur-elliott: alle anderen Merkmale konstant 0, zeigt, was Elliott allein trägt. */
const EDIR = arg("elliott-dir", null), NUR_E = process.argv.includes("--nur-elliott");
/* Gegenprobe (Owner 21.12.2026): --proxy ergänzt zwei Nicht-Elliott-Merkmale, die Alter und Größe einer langen Welle nachbilden könnten
   (alter = Wochen seit der ersten Notiz, wAll = log Kurs / erster Kurs); --nur a,b,e* behält nur diese Merkmale (Präfix mit *), alle
   anderen konstant 0; --ohne a,b nimmt Merkmale heraus. */
const PROXY = process.argv.includes("--proxy"), NUR = (arg("nur", "") || "").split(",").filter(Boolean), OHNE = (arg("ohne", "") || "").split(",").filter(Boolean);
const ZIEL = arg("ziel", "rendite"), OHNE_MARKT = process.argv.includes("--ohne-markt"), PIT = arg("pit", null), EXTRA = arg("extra-dir", null), INDEX = arg("index", "SP500,NDX").split(",");
const RAND = rng(20261130), t0 = Date.now(), log = (...a) => console.error(((Date.now() - t0) / 1000).toFixed(0) + "s", ...a);

/* ---------- Kalender und Vergleichsreihen */
function weekKey(d) { const t = Date.parse(d + "T00:00:00Z"), day = (new Date(t).getUTCDay() + 2) % 7; return new Date(t - day * 864e5).toISOString().slice(0, 10); }
function weekly(points) { const out = []; let key = null; for (const [d, v] of points) { const k = weekKey(d); if (k === key) out[out.length - 1] = [d, v]; else { out.push([d, v]); key = k; } } return out; }
const ser = (s) => weekly(JSON.parse(readFileSync(join(ROOT, "quant/data/market/multi-asset/series", s + ".json"), "utf8")).points);
const SPY = ser("SPY"), QQQ = ser("QQQ");
const CAL = SPY.map((p) => weekKey(p[0])).filter((k) => k >= weekKey("2000-01-01")), NW = CAL.length, KI = new Map(CAL.map((k, i) => [k, i]));
const onCal = (pts) => { const a = new Float64Array(NW).fill(NaN); for (const [d, v] of pts) { const i = KI.get(weekKey(d)); if (i !== undefined && v > 0) a[i] = v; } return a; };
const spy = onCal(SPY), qqq = onCal(QQQ), i0 = CAL.findIndex((k) => k >= weekKey(FROM)), lockFrom = NW - SPERRE;

/* ---------- Universum (Mitgliedschaft zum Zeitpunkt, wenn --pit) */
const fileOf = (tk, s = "") => { try { return ID.securityIdForTicker(tk) + s + ".json"; } catch { return null; } };
const dirOf = {}; const extra = EXTRA && existsSync(EXTRA) ? readdirSync(EXTRA).filter((f) => f.endsWith("__d.json")) : [];
extra.forEach((f) => (dirOf[f] = EXTRA));
const load = (f) => { try { return JSON.parse(readFileSync(join(dirOf[f] || D, f), "utf8")); } catch { return null; } };
const uni = new Map();   // Datei -> [[vonIdx, bisIdx]]
if (PIT) {
  for (const ln of readFileSync(PIT, "utf8").trim().split(/\r?\n/).slice(1)) {
    const [tk, a, b] = ln.split(","), end = b || "9999-12-31"; if (end < FROM) continue;
    const cands = [...new Set([tk, tk.replace(".", "")].flatMap((x) => [fileOf(x), fileOf(x, "__d")]))].filter((x) => x && (dirOf[x] || existsSync(join(D, x))));
    if (!cands.length) continue;
    const f = cands.find((x) => x.endsWith("__d.json") && end < "9999") || cands[0];
    const ia = Math.max(0, CAL.findIndex((k) => k >= weekKey(a))), ib = end === "9999-12-31" ? NW - 1 : (CAL.findIndex((k) => k > weekKey(end)) - 1 + NW) % NW;
    (uni.get(f) || uni.set(f, []).get(f)).push([ia, ib]);
  }
} else {
  for (const id of INDEX) { const p = join(ROOT, "quant/data/market/index-membership", id + ".json"); if (!existsSync(p)) continue; for (const m of JSON.parse(readFileSync(p, "utf8")).members) { const f = fileOf(m.symbol); if (f && existsSync(join(D, f))) uni.set(f, [[0, NW - 1]]); } }
}
log("Universum", uni.size, "Reihen");

/* ---------- Merkmale je Aktie und Woche */
const FEAT_BASIS = ["r1", "r4", "r13", "r26", "r52", "d10", "d20", "d30", "d40", "s10", "s40", "m10_40", "rsi", "drsi", "macd", "stoch", "bb", "vol13", "vol52", "dd52", "ddAll", "up52", "wHi", "zonen", "zDist", "round", "trend", "rs13", "rs26", "rs52", "mSpy40", "mSpy13", "mVol"];
const FEAT = FEAT_BASIS.concat(PROXY ? ["alter", "wAll"] : [], EDIR ? ELLIOTT_FEAT : []);
const NF = FEAT.length, F = (n) => FEAT.indexOf(n);
function sma(c, n, i) { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) { if (!(c[k] > 0)) return NaN; s += c[k]; } return s / n; }
function ema(c, n) { const o = new Float64Array(c.length).fill(NaN), a = 2 / (n + 1); let e = NaN; for (let i = 0; i < c.length; i++) { if (!(c[i] > 0)) { e = NaN; continue; } e = isNaN(e) ? c[i] : a * c[i] + (1 - a) * e; o[i] = e; } return o; }
function std(c, n, i) { if (i < n) return NaN; let s = 0, q = 0; for (let k = i - n + 1; k <= i; k++) { const r = Math.log(c[k] / c[k - 1]); if (!isFinite(r)) return NaN; s += r; q += r * r; } const m = s / n; return Math.sqrt(Math.max(0, q / n - m * m)); }
const spyM40 = Float64Array.from(spy, (_, i) => spy[i] / sma(spy, 40, i) - 1), spyR13 = Float64Array.from(spy, (_, i) => spy[i] / spy[i - 13] - 1), spyV = Float64Array.from(spy, (_, i) => std(spy, 13, i));
const stocks = [];
for (const [f, iv] of uni) {
  const j = load(f); if (!j || !j.points || j.points.length < 60) continue;
  const c = onCal(j.points); for (let i = 1; i < NW; i++) if (!(c[i] > 0) && c[i - 1] > 0 && j.points.at(-1)[0] >= CAL[i]) c[i] = c[i - 1];   // Feiertagswochen
  const lastIdx = (() => { for (let i = NW - 1; i >= 0; i--) if (c[i] > 0) return i; return -1; })();
  const e12 = ema(c, 12), e26 = ema(c, 26), mac = Float64Array.from(c, (_, i) => e12[i] - e26[i]), sig = ema(mac.map((v) => (isNaN(v) ? NaN : v + 1e6)), 9).map((v) => v - 1e6);
  const X = new Float32Array(NW * NF).fill(NaN);
  let ath = 0; const piv = [];   // bestätigte Wendepunkte (±4 Wochen, kausal: erst 4 Wochen später bekannt)
  let gain = 0, loss = 0, rsiPrev = NaN;
  for (let i = 1; i < NW; i++) {
    if (!(c[i] > 0)) continue;
    ath = Math.max(ath, c[i]);
    if (c[i - 1] > 0) { const d = c[i] - c[i - 1]; gain = (gain * 13 + Math.max(0, d)) / 14; loss = (loss * 13 + Math.max(0, -d)) / 14; }
    const k = i - 4; if (k >= 4) { const w = []; for (let q = k - 4; q <= k + 4; q++) w.push(c[q]); if (w.every((v) => v > 0)) { if (c[k] === Math.max(...w)) piv.push([k, c[k], 1]); if (c[k] === Math.min(...w)) piv.push([k, c[k], -1]); } }
    if (i < 60 || !(c[i - 52] > 0)) continue;
    const x = (n, v) => { X[i * NF + F(n)] = v; }, m10 = sma(c, 10, i), m20 = sma(c, 20, i), m30 = sma(c, 30, i), m40 = sma(c, 40, i), m40p = sma(c, 40, i - 8), m10p = sma(c, 10, i - 4);
    x("r1", c[i] / c[i - 1] - 1); x("r4", c[i] / c[i - 4] - 1); x("r13", c[i] / c[i - 13] - 1); x("r26", c[i] / c[i - 26] - 1); x("r52", c[i] / c[i - 52] - 1);
    x("d10", c[i] / m10 - 1); x("d20", c[i] / m20 - 1); x("d30", c[i] / m30 - 1); x("d40", c[i] / m40 - 1); x("s10", m10 / m10p - 1); x("s40", m40 / m40p - 1); x("m10_40", m10 / m40 - 1);
    const rsi = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss); x("rsi", rsi); x("drsi", rsi - rsiPrev); rsiPrev = rsi;
    x("macd", (mac[i] - sig[i]) / c[i]);
    let hi14 = 0, lo14 = Infinity; for (let q = i - 13; q <= i; q++) { hi14 = Math.max(hi14, c[q]); lo14 = Math.min(lo14, c[q]); } x("stoch", hi14 > lo14 ? (c[i] - lo14) / (hi14 - lo14) : 0.5);
    let s20 = 0; for (let q = i - 19; q <= i; q++) s20 += (c[q] - m20) ** 2; const sd20 = Math.sqrt(s20 / 20); x("bb", sd20 > 0 ? (c[i] - (m20 - 2 * sd20)) / (4 * sd20) : 0.5);
    x("vol13", std(c, 13, i)); x("vol52", std(c, 52, i));
    let hi52 = 0, lo52 = Infinity, wHi = 0; for (let q = i - 51; q <= i; q++) { if (c[q] >= hi52) { hi52 = c[q]; wHi = i - q; } lo52 = Math.min(lo52, c[q]); }
    x("dd52", c[i] / hi52 - 1); x("ddAll", c[i] / ath - 1); x("up52", c[i] / lo52 - 1); x("wHi", wHi);
    /* Zonenquellen im Band 0–6 % unter dem Kurs: Unterstützung (Wendepunkte der letzten 3 Jahre), 10/40-Wochen-Linie, altes Hoch, runde Marke */
    const lo = c[i] * 0.94, inB = (v) => v >= lo && v <= c[i] * 1.0;
    let z = 0, near = 1; const P3 = piv.filter((p) => p[0] >= i - 156);
    const sup = P3.filter((p) => inB(p[1])).length; if (sup >= 2) z++; if (inB(m10)) z++; if (inB(m40)) z++;
    if (P3.some((p) => p[2] > 0 && p[0] < i - 8 && inB(p[1]))) z++;
    const mag = Math.pow(10, Math.floor(Math.log10(c[i]))), step = mag >= 10 ? mag / 2 : mag, rnd = Math.floor(c[i] / step) * step; if (inB(rnd)) z++;
    for (const v of [m10, m40, ...P3.map((p) => p[1])]) if (v < c[i]) near = Math.min(near, 1 - v / c[i]);
    x("zonen", z); x("zDist", near); x("round", (c[i] - rnd) / c[i]);
    x("trend", (c[i] > m10 ? 1 : 0) + (m10 > m30 ? 1 : 0) + (m30 > m40 ? 1 : 0) + (m40 > m40p ? 1 : 0));
    if (PROXY) { x("alter", (Date.parse(CAL[i]) - Date.parse(j.points[0][0])) / 6048e5); x("wAll", Math.log(c[i] / j.points[0][1])); }
    x("mSpy40", spyM40[i]); x("mSpy13", spyR13[i]); x("mVol", spyV[i]);
  }
  if (EDIR) {   // Elliott-Merkmale: je Kalenderwoche die letzte Zählung bis dahin (höchstens 4 Wochen alt)
    let e = null; try { e = JSON.parse(readFileSync(join(EDIR, f), "utf8")); } catch { e = null; }
    if (e && e.k.length) { let q = 0, last = -1; const at = new Map(e.k.map((k, n) => [k, n]));
      for (let i = 0; i < NW; i++) { if (at.has(CAL[i])) { last = i; q = at.get(CAL[i]); } if (last < 0 || i - last > 4 || !(c[i] > 0)) continue;
        e.x[q].forEach((v, n) => { X[i * NF + NF - ELLIOTT_FEAT.length + n] = v == null ? NaN : v; }); } }
  }
  stocks.push({ f, t: j.ticker || f.replace(/^ref_|(__d)?\.json$/g, ""), c, X, iv, lastIdx, rec: j.terminal?.recovery ?? 1 });
}
if (OHNE_MARKT) for (const s of stocks) for (let i = 0; i < NW; i++) for (const n of ["mSpy40", "mSpy13", "mVol"]) s.X[i * NF + F(n)] = 0;   // --ohne-markt: Marktlage nicht als Merkmal
log("Merkmale", stocks.length, "Aktien");
const isMem = (s, i) => s.iv.some(([a, b]) => i >= a && i <= b) && i <= s.lastIdx;

/* Relative Stärke im Querschnitt (Perzentil) und Ziel: Rang der Rendite der nächsten H Wochen */
const Y = stocks.map(() => new Float32Array(NW).fill(NaN)), FWD = stocks.map(() => new Float32Array(NW).fill(NaN));
for (let i = 0; i < NW; i++) {
  for (const [nm, src] of [["rs13", "r13"], ["rs26", "r26"], ["rs52", "r52"]]) {
    const v = []; stocks.forEach((s, k) => { const q = s.X[i * NF + F(src)]; if (!isNaN(q) && isMem(s, i)) v.push([q, k]); });
    v.sort((a, b) => a[0] - b[0]); v.forEach(([, k], r) => (stocks[k].X[i * NF + F(nm)] = r / Math.max(1, v.length - 1)));
  }
  if (i + H >= NW) continue;
  /* --ziel risiko: Rang der Rendite je Schwankung (13 Wochen), damit das Modell nicht einfach die schwankungsstärksten Titel wählt */
  const v = []; stocks.forEach((s, k) => { if (!isMem(s, i) || !(s.c[i] > 0)) return; let e = s.c[i + H]; if (!(e > 0)) { e = i + H > s.lastIdx ? s.c[s.lastIdx] * s.rec : NaN; } if (!(e > 0)) return;
    const r = e / s.c[i] - 1, vol = s.X[i * NF + F("vol13")]; v.push([ZIEL === "risiko" ? r / Math.max(0.01, isNaN(vol) ? 0.05 : vol) : r, k, r]); });
  v.sort((a, b) => a[0] - b[0]); v.forEach(([, k, r], q) => { Y[k][i] = q / Math.max(1, v.length - 1); FWD[k][i] = r; });
}
log("Ziele berechnet");
const passt = (n, L) => L.some((q) => (q.endsWith("*") ? n.startsWith(q.slice(0, -1)) : n === q));
const AUS = FEAT.map((n, k) => k).filter((k) => (NUR.length && !passt(FEAT[k], NUR)) || passt(FEAT[k], OHNE));
if (AUS.length) for (const s of stocks) for (let i = 0; i < NW; i++) if (!isNaN(s.X[i * NF])) for (const k of AUS) s.X[i * NF + k] = 0;
if (NUR_E) for (const s of stocks) for (let i = 0; i < NW; i++) if (!isNaN(s.X[i * NF])) for (let n = 0; n < FEAT_BASIS.length; n++) s.X[i * NF + n] = 0;   // nach Relativer Stärke und Ziel

/* ---------- Gradient Boosting (Regression, Histogramm-Splits, reine JS-Implementierung) */
function fitGBM(rows, y) {
  const n = rows.length, B = 32, edges = [], bins = new Uint8Array(n * NF);
  for (let f = 0; f < NF; f++) {
    const v = []; for (let r = 0; r < n; r += Math.max(1, Math.floor(n / 20000))) { const q = rows[r][f]; if (!isNaN(q)) v.push(q); }
    v.sort((a, b) => a - b); const e = []; for (let b = 1; b < B - 1; b++) e.push(v[Math.floor((b / (B - 1)) * (v.length - 1))] ?? 0); edges.push(e);
    for (let r = 0; r < n; r++) { const q = rows[r][f]; let b = 0; if (isNaN(q)) b = B - 1; else { let lo = 0, hi = e.length; while (lo < hi) { const m = (lo + hi) >> 1; if (e[m] < q) lo = m + 1; else hi = m; } b = lo; } bins[r * NF + f] = b; }
  }
  const base = y.reduce((a, b) => a + b, 0) / n, pred = new Float64Array(n).fill(base), trees = [], LR = 0.05, MIN = Math.max(200, n / 2000), gainF = new Float64Array(NF);
  for (let t = 0; t < TREES; t++) {
    const g = Float64Array.from(y, (v, r) => v - pred[r]);
    const nodes = [];
    const grow = (idx, depth) => {
      let sum = 0; for (const r of idx) sum += g[r];
      const node = { v: sum / idx.length };
      if (depth >= DEPTH || idx.length < 2 * MIN) { nodes.push(node); return node; }
      let best = null;
      for (let f = 0; f < NF; f++) {
        const hs = new Float64Array(B), hc = new Uint32Array(B); for (const r of idx) { const b = bins[r * NF + f]; hs[b] += g[r]; hc[b]++; }
        let ls = 0, lc = 0; for (let b = 0; b < B - 2; b++) { ls += hs[b]; lc += hc[b]; const rc = idx.length - lc - hc[B - 1], rs = sum - ls - hs[B - 1]; if (lc < MIN || rc < MIN) continue;
          const gain = (ls * ls) / lc + (rs * rs) / rc - (sum * sum) / idx.length; if (!best || gain > best.gain) best = { f, b, gain, nanLeft: hs[B - 1] / Math.max(1, hc[B - 1]) < ls / lc }; }
      }
      if (!best || best.gain <= 0) { nodes.push(node); return node; }
      gainF[best.f] += best.gain;
      const L = [], R = []; for (const r of idx) { const b = bins[r * NF + best.f]; (b === B - 1 ? best.nanLeft : b <= best.b) ? L.push(r) : R.push(r); }
      Object.assign(node, { f: best.f, th: edges[best.f][best.b], nanLeft: best.nanLeft, l: grow(L, depth + 1), r: grow(R, depth + 1) });
      delete node.v; return node;
    };
    const sub = []; for (let r = 0; r < n; r++) if (RAND() < 0.6) sub.push(r);
    const tree = grow(sub, 0); trees.push(tree);
    for (let r = 0; r < n; r++) pred[r] += LR * walk(tree, rows[r]);
  }
  return { base, trees, LR, gain: Array.from(gainF) };
}
function walk(n, x) { while (n.f !== undefined) { const q = x[n.f]; n = isNaN(q) ? (n.nanLeft ? n.l : n.r) : q <= n.th ? n.l : n.r; } return n.v; }
const predict = (m, x) => m.trees.reduce((s, t) => s + m.LR * walk(t, x), m.base);
const rowOf = (s, i) => s.X.subarray(i * NF, (i + 1) * NF);

/* ---------- Walk-forward: je Prüfjahr neu lernen, Bewertung aller Mitglieder jeder Woche */
const SCORE = stocks.map(() => new Float32Array(NW).fill(NaN));
const years = [...new Set(CAL.slice(Math.max(i0, CAL.findIndex((k) => k >= "2010-01-01"))).map((k) => k.slice(0, 4)))];
const gainSum = new Float64Array(NF);
for (const yr of years) {
  const ys = CAL.findIndex((k) => k.slice(0, 4) === yr), ye = Math.min(lockFrom, (CAL.findIndex((k) => k.slice(0, 4) > yr) + NW) % NW || NW);
  const isLast = ye >= lockFrom, from = ys, to = isLast ? NW : ye;
  const rows = [], y = [];
  for (const s of stocks) for (let i = i0; i + H < ys; i += 2) { if (!isMem(s, i) || isNaN(Y[stocks.indexOf(s)][i]) || isNaN(s.X[i * NF])) continue; rows.push(rowOf(s, i)); y.push(Y[stocks.indexOf(s)][i]); }
  if (rows.length < 5000) continue;
  const m = fitGBM(rows, y); m.gain.forEach((g, k) => (gainSum[k] += g));
  stocks.forEach((s, k) => { for (let i = from; i < to; i++) if (isMem(s, i) && !isNaN(s.X[i * NF])) SCORE[k][i] = predict(m, rowOf(s, i)); });
  log("Jahr", yr, "gelernt aus", rows.length, "Zeilen");
  if (isLast) break;
}

/* ---------- Messung 1: Zehntel der Bewertung */
function deciles(a, b) {
  const D10 = Array.from({ length: 10 }, () => ({ n: 0, ex: 0, pos: 0 }));
  for (let i = a; i < b && i + H < NW; i++) {
    const v = []; stocks.forEach((s, k) => { const q = SCORE[k][i], r = FWD[k][i]; if (!isNaN(q) && !isNaN(r)) v.push([q, r]); });
    if (v.length < 50) continue; const med = v.map((x) => x[1]).sort((p, q) => p - q)[v.length >> 1];
    v.sort((p, q) => p[0] - q[0]); v.forEach(([, r], j) => { const d = D10[Math.min(9, Math.floor((j / v.length) * 10))]; d.n++; d.ex += r - med; if (r > med) d.pos++; });
  }
  return D10.map((d, j) => ({ zehntel: j + 1, faelle: d.n, ueberrenditeProzent: +((d.ex / Math.max(1, d.n)) * 100).toFixed(2), anteilUeberMedian: +((d.pos / Math.max(1, d.n)) * 100).toFixed(1) }));
}
const iTest = CAL.findIndex((k) => k >= "2010-01-01");

/* ---------- Messung 2: Musterdepot */
function depot(rank, a, b) {
  let eq = 1, peak = 1, mdd = 0; const byYear = {}, held = new Set(); let turns = 0;
  for (let i = a; i + HOLD <= b && i + HOLD < NW; i += HOLD) {
    const v = []; stocks.forEach((s, k) => { const q = rank(k, i); if (!isNaN(q) && isMem(s, i) && s.c[i] > 0) v.push([q, k]); });
    if (v.length < TOP * 2) continue; v.sort((p, q) => q[0] - p[0]); const pick = v.slice(0, TOP).map((x) => x[1]);
    const nw = new Set(pick); let chg = 0; nw.forEach((k) => { if (!held.has(k)) chg++; }); held.forEach((k) => { if (!nw.has(k)) chg++; }); turns += chg;
    held.clear(); nw.forEach((k) => held.add(k));
    let r = 0; for (const k of pick) { const s = stocks[k]; let e = s.c[i + HOLD]; if (!(e > 0)) e = i + HOLD > s.lastIdx ? s.c[s.lastIdx] * s.rec : s.c[i]; r += e / s.c[i] - 1; }
    r = r / pick.length - COST * (chg / TOP);
    eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1);
    const yr = CAL[i].slice(0, 4); byYear[yr] = (byYear[yr] ?? 1) * (1 + r);
  }
  const yrs = (b - a) / 52.18;
  return { cagr: +((Math.pow(eq, 1 / yrs) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), umschlagJeJahr: +(turns / TOP / yrs).toFixed(1), jahre: Object.fromEntries(Object.entries(byYear).map(([y, v]) => [y, +((v - 1) * 100).toFixed(1)])) };
}
function bench(px, a, b) { let eq = 1, peak = 1, mdd = 0; const byYear = {}; for (let i = a; i + HOLD <= b && i + HOLD < NW; i += HOLD) { const r = px[i + HOLD] / px[i] - 1; if (!isFinite(r)) continue; eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); const yr = CAL[i].slice(0, 4); byYear[yr] = (byYear[yr] ?? 1) * (1 + r); } return { cagr: +((Math.pow(eq, 52.18 / (b - a)) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), jahre: Object.fromEntries(Object.entries(byYear).map(([y, v]) => [y, +((v - 1) * 100).toFixed(1)])) }; }
const rankModel = (k, i) => SCORE[k][i], rankRS = (k, i) => { const s = stocks[k]; return s.c[i - 4] > 0 && s.c[i - 52] > 0 ? s.c[i - 4] / s.c[i - 52] : NaN; }, rankEq = (k, i) => (isNaN(SCORE[k][i]) ? NaN : RAND());
function eqUni(a, b) { const save = TOP; return depotAll(a, b); }
function depotAll(a, b) { let eq = 1, peak = 1, mdd = 0; const byYear = {}; for (let i = a; i + HOLD <= b && i + HOLD < NW; i += HOLD) { let r = 0, n = 0; stocks.forEach((s, k) => { if (!isMem(s, i) || !(s.c[i] > 0) || isNaN(SCORE[k][i])) return; let e = s.c[i + HOLD]; if (!(e > 0)) e = i + HOLD > s.lastIdx ? s.c[s.lastIdx] * s.rec : s.c[i]; r += e / s.c[i] - 1; n++; }); if (!n) continue; r /= n; eq *= 1 + r; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); const yr = CAL[i].slice(0, 4); byYear[yr] = (byYear[yr] ?? 1) * (1 + r); } return { cagr: +((Math.pow(eq, 52.18 / (b - a)) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), jahre: Object.fromEntries(Object.entries(byYear).map(([y, v]) => [y, +((v - 1) * 100).toFixed(1)])) }; }
const span = (a, b) => ({ modell: depot(rankModel, a, b), nurRelativeStaerke: depot(rankRS, a, b), universumGleichgewichtet: depotAll(a, b), SPY: bench(spy, a, b), QQQ: bench(qqq, a, b) });
const out = {
  schema: "vu-technical-ki-forschung-1", label: "Forschung, nicht zertifiziert", generatedAt: new Date().toISOString(),
  params: { ziel: ZIEL, ohneMarkt: OHNE_MARKT, elliott: !!EDIR, nurElliott: NUR_E, proxy: PROXY, nur: NUR, ohne: OHNE, universum: PIT ? "S&P 500 zum Zeitpunkt" : INDEX.join("+") + " (heutige Mitglieder)", delistete: extra.length, aktien: stocks.length, von: FROM, pruefAb: CAL[iTest], gesperrtAb: CAL[lockFrom], horizontWochen: H, top: TOP, haltWochen: HOLD, kostenJeSeite: COST, baeume: TREES, tiefe: DEPTH, merkmale: FEAT },
  zehntelPruefjahre: deciles(iTest, lockFrom), zehntelGesperrt: deciles(lockFrom, NW),
  depotPruefjahre: span(iTest, lockFrom), depotGesperrt: span(lockFrom, NW),
  merkmalsGewicht: FEAT.map((n, k) => [n, +(gainSum[k] / gainSum.reduce((a, b) => a + b, 0) * 100).toFixed(1)]).sort((a, b) => b[1] - a[1])
};
mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, "ki-forschung.json"), JSON.stringify(out, null, 1));
const d = out.depotPruefjahre, g = out.depotGesperrt;
console.log(JSON.stringify({ params: { ...out.params, merkmale: FEAT.length }, zehntel: out.zehntelPruefjahre.map((z) => z.ueberrenditeProzent), depot: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, [v.cagr, v.maxVerlust]])), gesperrt: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.cagr])), top: out.merkmalsGewicht.slice(0, 10) }, null, 1));
