#!/usr/bin/env node
/* Technical Ideen-Engine, Stufe 3 (Owner 03.12.2026; Forschung, nicht zertifiziert). Nur im Actions-Lauf (research.yml, Modus merkmale-bausteine).
   Feste Auswahlregel: jeden Monatsultimo die 1.000 liquidesten Titel ≥ 5 $, Rang = Mittel der Perzentile von Momentum 12-1,
   Bruttogewinn je Bilanzsumme und Rückkäufen; Kandidaten = Top 20 mit Haltepuffer 40.
   Lesart (Owner 02.12.2026): fehlt die Aktienzahl, gilt die verwässerte Durchschnittszahl; fehlt der Bruttogewinn, gilt die operative
   Profitabilität (Betriebsergebnis + F&E je Bilanzsumme). Zum Vergleich auch die alte Lesart ohne diesen Ersatz.
   Fünf charttechnische Bausteine, vorab festgelegt (keine Schwellen gesucht), je einzeln auf die Regel gesetzt; Prüfung wöchentlich:
     A nicht überdehnt: Einstieg nur bei Schluss ≤ 1,10 × 50-Tage-Linie (≈ 10 Wochen)
     B Weinstein-Ausstieg: Wochenschluss unter der fallenden 150-Tage-Linie (≈ 30 Wochen) → raus; Wiedereinstieg, wenn wieder darüber
     C Volumen: Einstieg nur bei mehr Volumen an Auf- als an Abtagen (50 Tage)
     D Ausbruch: Einstieg nur in einer Woche mit Schluss über dem Hoch der 50 Tage davor und Wochenvolumen ≥ 1,5 × Schnitt (50 Tage)
     E RSI: Einstieg nur bei RSI 14 Wochen zwischen 50 und 75
   Handel zur nächsten Eröffnung, Kosten je Seite nach Umsatz (engine.mjs#sideBps), freie Plätze in Kasse (0 %), 20 Plätze zu je 1/20.
   Aufruf: node scripts/research/ki-engine/stufe3.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { loadInputs, parseArgs, monthEnds, priceFeatures, fundamentalFeatures, pctRank } from "../backtest2/merkmale.mjs";
import { sideBps } from "../backtest2/engine.mjs";
import { valueAt } from "../backtest2/search.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PIT = require(path.join(ROOT, "quant/engines/pit-fundamental-history.js"));
const a = parseArgs(process.argv.filter((x) => x !== "--universen"));
const TOP = 20, BUF = 40, SPERRE = 12, isNum = (x) => typeof x === "number" && Number.isFinite(x);
const log = (...x) => console.error(new Date().toISOString().slice(11, 19), ...x);
const { m, bench, counts, diagnostics, bundleOf } = loadInputs(a);
const T = m.T, D = m.dates;
log("Markt", JSON.stringify(counts));

/* Wochenenden (letzter Handelstag je Kalenderwoche) */
const wk = (d) => { const t = Date.parse(d + "T00:00:00Z"), day = (new Date(t).getUTCDay() + 6) % 7; return new Date(t - day * 864e5).toISOString().slice(0, 10); };
const WE = []; for (let t = 0; t < T; t++) if (t === T - 1 || wk(D[t + 1]) !== wk(D[t])) WE.push(t);
const weOf = new Int32Array(T).fill(-1); { let j = 0; for (let t = 0; t < T; t++) { while (j < WE.length && WE[j] < t) j++; weOf[t] = j; } }

/* Auswahl je Monat (beide Lesarten) */
function fund(b, date, raw, ersatz) {
  const ff = fundamentalFeatures(b, date, raw); if (!ff || !b) return ff;
  if (!ersatz) return ff;
  const day = new Date(Date.parse(date) - 864e5).toISOString().slice(0, 10), L = (k) => PIT.latest(b, k, day);
  if (ff.buyback == null) { const ch = PIT.changeOver(b, "diluted_weighted_average_shares", day, 1); if (isNum(ch) && Math.abs(ch) < 1) ff.buyback = -ch; }
  if (ff.gpa == null) { const oi = L("operating_income"), rd = L("research_and_development") || 0, as = L("total_assets"); if (as > 0 && isNum(oi)) ff.gpa = (oi + rd) / as; }
  return ff;
}
const ends = monthEnds(D, 2013);
function selection(ersatz, maxRank = 1000, minAdv = 0) {
  const sel = []; let held = new Set(), cover = 0, n = 0;
  for (const t of ends) {
    const rows = [];
    for (let s = 0; s < m.S; s++) {
      const i = s * T + t; if (!(m.rank[i] <= maxRank && m.rc[i] >= 5 && !(m.adv[i] < minAdv))) continue;
      const pf = priceFeatures(m, s, t); if (!pf) continue;
      const ff = fund(bundleOf(s), D[t], m.rc[i], ersatz) || {};
      rows.push({ s, mom: pf.momentum12_1, gpa: ff.gpa, bb: ff.buyback });
    }
    const pm = pctRank(rows.map((r) => r.mom)), pg = pctRank(rows.map((r) => r.gpa)), pb = pctRank(rows.map((r) => r.bb));
    const ranked = rows.map((r, j) => [r.s, pm[j] != null && pg[j] != null && pb[j] != null ? (pm[j] + pg[j] + pb[j]) / 3 : null]).filter((x) => x[1] != null).sort((p, q) => q[1] - p[1]);
    cover += ranked.length / Math.max(1, rows.length); n++;
    const rk = new Map(ranked.map(([s], j) => [s, j])), pick = new Set([...held].filter((s) => rk.has(s) && rk.get(s) < BUF));
    for (const [s] of ranked) { if (pick.size >= TOP) break; pick.add(s); }
    sel.push({ t, set: pick }); held = pick;
  }
  return { sel, abdeckung: +(cover / n * 100).toFixed(1) };
}

/* Indikatoren zum Tag t eines Titels s (nur Balken bis t) */
function bars(s, t, n) { const base = s * T, idx = []; for (let k = t; k >= 0 && idx.length < n; k--) if (m.c[base + k] > 0) idx.push(k); return idx; }
function sma(s, t, n) { const ix = bars(s, t, n); if (ix.length < n) return NaN; let q = 0; for (const k of ix) q += m.c[s * T + k]; return q / n; }
function ind(s, t, id) {
  const base = s * T, c = m.c[base + t]; if (!(c > 0)) return false;
  if (id === "A") { const s50 = m.sma50[base + t]; return s50 > 0 && c <= 1.10 * s50; }
  if (id === "C") { const ix = bars(s, t, 51); if (ix.length < 51) return false; let up = 0, dn = 0; for (let j = 0; j < 50; j++) { const v = m.v[base + ix[j]] || 0; if (m.c[base + ix[j]] > m.c[base + ix[j + 1]]) up += v; else dn += v; } return up > dn; }
  if (id === "D") { const ix = bars(s, t, 56); if (ix.length < 56) return false; let hi = 0, v50 = 0, v5 = 0; for (let j = 5; j < 55; j++) { hi = Math.max(hi, m.h[base + ix[j]]); v50 += m.v[base + ix[j]] || 0; } for (let j = 0; j < 5; j++) v5 += m.v[base + ix[j]] || 0; return c > hi && v5 / 5 >= 1.5 * v50 / 50; }
  if (id === "E") { const w = []; for (let j = weOf[t]; j >= 0 && w.length < 60; j--) { const k = WE[j]; if (m.c[base + k] > 0) w.push(m.c[base + k]); } if (w.length < 30) return false; w.reverse(); let g = 0, l = 0; for (let k = 1; k < w.length; k++) { const d = w[k] - w[k - 1]; g = (g * 13 + Math.max(0, d)) / 14; l = (l * 13 + Math.max(0, -d)) / 14; } const r = l === 0 ? 100 : 100 - 100 / (1 + g / l); return r >= 50 && r <= 75; }
  return true;
}
function weinsteinExit(s, t) { const c = m.c[s * T + t], s150 = sma(s, t, 150), p = bars(s, t, 21); const s150p = p.length === 21 ? sma(s, p[20], 150) : NaN; return isNum(s150) && isNum(s150p) && c < s150 && s150 < s150p; }

/* Wochen-Simulation: Kasse + Positionswerte; Einstieg mit Kapital/20 (höchstens die Kasse), Ausstieg zur nächsten Eröffnung */
function sim(sel, id, from, to) {
  const sAt = new Map(sel.map((x) => [x.t, x.set])); let set = new Set(); const pos = new Map(); let cash = 1, peak = 1, mdd = 0, trades = 0, invSum = 0, nW = 0, prevEq = 1; const yr = {};
  const openAfter = (s, t) => { for (let k = t + 1; k < Math.min(T, t + 6); k++) if (m.o[s * T + k] > 0) return m.o[s * T + k]; return null; };
  const ft = sel.findLast ? sel.findLast((x) => x.t <= from) : null; if (ft) set = ft.set;
  for (let j = 1; j < WE.length; j++) {
    const t0 = WE[j - 1], t1 = WE[j]; if (t1 <= from) continue;
    for (const [s, p] of [...pos]) {
      const base = s * T, term = m.terminal[s]; let end = NaN;
      if (term >= 0 && term <= t1) { end = m.c[base + term] * m.recovery[s]; p.v *= end / p.ref; cash += p.v; pos.delete(s); continue; }
      for (let k = t1; k > t0; k--) if (m.c[base + k] > 0) { end = m.c[base + k]; break; }
      if (end > 0) { p.v *= end / p.ref; p.ref = end; }
    }
    let inv = 0; pos.forEach((p) => (inv += p.v)); const eq = cash + inv;
    const r = eq / prevEq - 1; prevEq = eq; invSum += inv / eq; nW++;
    peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); const y = D[t1].slice(0, 4); yr[y] = (yr[y] ?? 1) * (1 + r);
    if (t1 >= to) break;
    if (sAt.has(t1)) set = sAt.get(t1);
    for (const [s, p] of [...pos]) {
      if (set.has(s) && !(id === "B" && weinsteinExit(s, t1))) continue;
      const o = openAfter(s, t1); const v = o ? p.v * (o / p.ref) : p.v;
      cash += v * (1 - sideBps(m.adv[s * T + t1]) / 1e4); pos.delete(s); trades++;
    }
    for (const s of set) {
      if (pos.has(s) || pos.size >= TOP) continue;
      if (id === "B" ? weinsteinExit(s, t1) : !ind(s, t1, id)) continue;
      const o = openAfter(s, t1); if (!o) continue;
      let iv = 0; pos.forEach((p) => (iv += p.v)); const amt = Math.min(cash, (cash + iv) / TOP); if (amt <= 1e-9) break;
      const c1 = m.c[s * T + t1] > 0 ? m.c[s * T + t1] : o;   // Wert ab Eröffnung; bis zum nächsten Wochenschluss läuft er über ref = Eröffnung
      cash -= amt; pos.set(s, { v: amt * (1 - sideBps(m.adv[s * T + t1]) / 1e4), ref: o }); trades++;
    }
  }
  const wks = nW;
  return { cagr: +((Math.pow(prevEq, 52.18 / Math.max(1, wks)) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), investiert: +((invSum / Math.max(1, nW)) * 100).toFixed(0), tradesJeJahr: Math.round(trades / Math.max(1, wks / 52.18)),
    jahre: Object.fromEntries(Object.entries(yr).map(([k, v]) => [k, +((v - 1) * 100).toFixed(1)])) };
}
function bm(sym, from, to) { const r = []; let eq = 1, peak = 1, mdd = 0; const yr = {}; for (let j = 1; j < WE.length; j++) { const t0 = WE[j - 1], t1 = WE[j]; if (t1 < from || t0 > to) continue; const x = valueAt(bench[sym], D[t1]) / valueAt(bench[sym], D[t0]) - 1; if (!isNum(x)) continue; eq *= 1 + x; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); const y = D[t1].slice(0, 4); yr[y] = (yr[y] ?? 1) * (1 + x); r.push(x); if (t1 >= to) break; } return { cagr: +((Math.pow(eq, 52.18 / Math.max(1, r.length)) - 1) * 100).toFixed(1), maxVerlust: +(mdd * 100).toFixed(1), jahre: Object.fromEntries(Object.entries(yr).map(([k, v]) => [k, +((v - 1) * 100).toFixed(1)])) }; }

/* --universen (Owner 06.12.2026): dieselbe Regel (neue Lesart, Top 20, Puffer 40) auf größeren Universen, vorab festgelegt:
   1.000 / 2.000 / 3.000 umsatzstärkste Titel ≥ 5 $ und alle Titel ≥ 5 $ mit Ø Dollarumsatz ≥ 2 Mio. $ (20 Tage). Nur die Regel, keine Bausteine. */
if (process.argv.includes("--universen")) {
  const from = D.findIndex((d) => d >= "2014-01-01"), lockT = ends[ends.length - 1 - SPERRE], last = T - 1, res = {};
  for (const [name, mr, ma] of [["1.000 umsatzstärkste", 1000, 0], ["2.000 umsatzstärkste", 2000, 0], ["3.000 umsatzstärkste", 3000, 0], ["alle ab 2 Mio. $ Umsatz", 65534, 2e6]]) {
    const u = selection(true, mr, ma); res[name] = { abdeckung: u.abdeckung, pruef: sim(u.sel, null, from, lockT), gesperrt: sim(u.sel, null, lockT, last) }; log(name, JSON.stringify(res[name].pruef).slice(0, 100));
  }
  res.SPY = { pruef: bm("SPY", from, lockT), gesperrt: bm("SPY", lockT, last) }; res.QQQ = { pruef: bm("QQQ", from, lockT), gesperrt: bm("QQQ", lockT, last) }; res.RSP = { pruef: bm("RSP", from, lockT), gesperrt: bm("RSP", lockT, last) };
  const spyY = res.SPY.pruef.jahre; for (const v of Object.values(res)) v.jahreVorSpy = Object.entries(v.pruef.jahre).filter(([y, x]) => x > (spyY[y] ?? Infinity)).length + "/" + Object.keys(v.pruef.jahre).length;
  fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, "ideen-universen.json"), JSON.stringify({ schema: "vu-technical-ideen-universen-1", label: "Forschung, nicht zertifiziert", daten: counts, fingerabdruck: diagnostics.dataFingerprint, pruefAb: D[from], gesperrtAb: D[lockT], ergebnis: res }, null, 1));
  console.log("UNIVERSEN " + JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [v.pruef.cagr, v.pruef.maxVerlust, v.jahreVorSpy, v.pruef.tradesJeJahr, v.gesperrt.cagr, v.gesperrt.maxVerlust, v.abdeckung ?? null, v.pruef.jahre]]))));
  process.exit(0);
}
const neu = selection(true), alt = selection(false);
log("Auswahl: Abdeckung neu", neu.abdeckung, "% alt", alt.abdeckung, "%");
const from = D.findIndex((d) => d >= "2014-01-01"), lockT = ends[ends.length - 1 - SPERRE], last = T - 1;
const out = { schema: "vu-technical-ideen-bausteine-1", label: "Forschung, nicht zertifiziert", generatedAt: new Date().toISOString(), daten: counts, fingerabdruck: diagnostics.dataFingerprint,
  abdeckungProzent: { neu: neu.abdeckung, alt: alt.abdeckung }, pruefAb: D[from], gesperrtAb: D[lockT], ergebnis: {} };
for (const [name, sel, id] of [["Regel (alte Lesart)", alt.sel, null], ["Regel (neue Lesart)", neu.sel, null], ["A nicht überdehnt", neu.sel, "A"], ["B Weinstein-Ausstieg", neu.sel, "B"], ["C Volumen", neu.sel, "C"], ["D Ausbruch mit Volumen", neu.sel, "D"], ["E RSI 50–75", neu.sel, "E"]]) {
  out.ergebnis[name] = { pruef: sim(sel, id, from, lockT), gesperrt: sim(sel, id, lockT, last) }; log(name, JSON.stringify(out.ergebnis[name].pruef).slice(0, 120));
}
out.ergebnis.SPY = { pruef: bm("SPY", from, lockT), gesperrt: bm("SPY", lockT, last) }; out.ergebnis.QQQ = { pruef: bm("QQQ", from, lockT), gesperrt: bm("QQQ", lockT, last) }; out.ergebnis.RSP = { pruef: bm("RSP", from, lockT), gesperrt: bm("RSP", lockT, last) };
const spyY = out.ergebnis.SPY.pruef.jahre, base = out.ergebnis["Regel (neue Lesart)"].pruef.jahre;
for (const [k, v] of Object.entries(out.ergebnis)) { if (!v.pruef.jahre) continue; v.jahreVorSpy = Object.entries(v.pruef.jahre).filter(([y, x]) => x > (spyY[y] ?? Infinity)).length + "/" + Object.keys(v.pruef.jahre).length; v.jahreVorRegel = Object.entries(v.pruef.jahre).filter(([y, x]) => x > (base[y] ?? Infinity)).length + "/" + Object.keys(v.pruef.jahre).length; }
fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, "ideen-bausteine.json"), JSON.stringify(out, null, 1));
console.log("BAUSTEINE " + JSON.stringify({ abdeckung: out.abdeckungProzent, ab: out.pruefAb, gesperrtAb: out.gesperrtAb, r: Object.fromEntries(Object.entries(out.ergebnis).map(([k, v]) => [k, [v.pruef.cagr, v.pruef.maxVerlust, v.pruef.investiert, v.pruef.tradesJeJahr, v.jahreVorSpy, v.jahreVorRegel, v.gesperrt.cagr, v.gesperrt.maxVerlust]])) }));
