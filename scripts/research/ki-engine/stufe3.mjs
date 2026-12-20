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
   --treffer (Owner 20.12.2026): Trefferquoten derselben Regel (neue Lesart, ohne Bausteine): Monate und Jahre vor SPY, Anteil Positionen im Plus,
   Anteil Ideen nach 3, 6 und 12 Monaten im Plus, Gewinner- und Verliererschnitt. Rendite und Auswahl unverändert.
   --elliott (Owner 20.12.2026): Elliott (Zählung von oben, elliott-topdown.js, kausal auf Wochenschlüssen) als Zeitpunkt für Aufnahme und
   Abgabe innerhalb derselben Regel. Vorab festgelegt, keine Schwellen gesucht:
     E1 Aufnahme nur ohne Abwärtsplan        E2 Aufnahme nur bei Aufwärtsplan
     E3 wie E1, dazu Abgabe bei Abwärtsplan  E4 wie E1, dazu Abgabe unter der Ungültig-Marke
     E5 Aufnahme erst, wenn der Kurs die Rücksetzer-Zone der Zählung erreicht hat (HKCM-Art)
   Erfolg (vorab): im Prüfzeitraum Rendite ≥ Regel − 1 Pp. und größter Verlust ≥ 5 Pp. kleiner, oder Rendite > Regel + 1 Pp.;
   dazu in der Mehrzahl der Jahre nicht schlechter und im gesperrten Jahr nicht schlechter als die Regel.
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
const a = parseArgs(process.argv.filter((x) => x !== "--universen" && x !== "--treffer" && x !== "--elliott"));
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
  if (id && id[0] === "E" && id.length === 2) return elliottEntry(s, t, id);
  if (id === "E") { const w = []; for (let j = weOf[t]; j >= 0 && w.length < 60; j--) { const k = WE[j]; if (m.c[base + k] > 0) w.push(m.c[base + k]); } if (w.length < 30) return false; w.reverse(); let g = 0, l = 0; for (let k = 1; k < w.length; k++) { const d = w[k] - w[k - 1]; g = (g * 13 + Math.max(0, d)) / 14; l = (l * 13 + Math.max(0, -d)) / 14; } const r = l === 0 ? 100 : 100 - 100 / (1 + g / l); return r >= 50 && r <= 75; }
  return true;
}
/* Elliott-Signal je Titel und Woche (kausal: nur Wochenschlüsse bis t), zwischengespeichert */
const TD = require(path.join(ROOT, "quant/engines/technical/elliott/elliott-topdown.js")), SSC = require(path.join(ROOT, "quant/engines/technical/elliott/setup-score.js"));
const WK = new Map(), ESIG = new Map(); let eCalls = 0;
function wochen(s) { if (WK.has(s)) return WK.get(s); const base = s * T, c = [], d = [], at = new Map(); for (let j = 0; j < WE.length; j++) { const t = WE[j]; let v = m.c[base + t]; if (!(v > 0)) continue; at.set(j, c.length); c.push(v); d.push(D[t]); } const w = { c, d, at }; WK.set(s, w); return w; }
function elli(s, t) {
  const j = weOf[t], key = s * 100000 + j; if (ESIG.has(key)) return ESIG.get(key);
  const w = wochen(s); let k = w.at.get(j), sig = null;
  if (k === undefined) { for (let jj = j; jj >= 0 && jj > j - 3; jj--) if (w.at.has(jj)) { k = w.at.get(jj); break; } }
  if (k !== undefined && k >= 104) {
    eCalls++; let r = null; try { r = TD.analyzeTopDown({ close: w.c, times: w.d, asOfIndex: k }); } catch { r = null; }
    if (r && r.status === "OK" && r.path && r.path.length) {
      const P = r.path, inv = r.primary && r.primary.invalidation, s0 = P[0], s1 = P[1]; let zone = null;
      if (s0 && s0.direction === "DOWN" && s1 && s1.direction === "UP") { const zb = s0.zone.tiers.find((z) => z.tier === "BASE"); if (zb) zone = zb.high; }
      sig = { plan: SSC.planDir(P), inv: inv && inv.direction === "below" ? inv.price : null, zone, c: w.c[k] };
    } else sig = { plan: null, inv: null, zone: null, c: w.c[k] };
  }
  ESIG.set(key, sig); return sig;
}
function elliottEntry(s, t, id) {
  const e = elli(s, t); if (!e) return id !== "E2" && id !== "E5";   // ohne Zählung (zu kurze Historie): E1/E3/E4 lassen zu, E2/E5 nicht
  if (id === "E2") return e.plan === "UP";
  if (id === "E5") return e.zone != null && e.c <= e.zone;
  return e.plan !== "DOWN";
}
function elliottExit(s, t, id) {
  if (id !== "E3" && id !== "E4") return false; const e = elli(s, t); if (!e) return false;
  if (id === "E3") return e.plan === "DOWN";
  return e.inv != null && e.c < e.inv;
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
      if (set.has(s) && !(id === "B" && weinsteinExit(s, t1)) && !(id && id[0] === "E" && elliottExit(s, t1, id))) continue;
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
/* --treffer (Owner 20.12.2026): Trefferquoten der Regel, gleiche Simulation wie sim(…, null, …), zusätzlich je Woche das Depot und je Position das Ergebnis. */
if (process.argv.includes("--treffer")) {
  const u = selection(true), from = D.findIndex((d) => d >= "2014-01-01"), lockT = ends[ends.length - 1 - SPERRE], last = T - 1;
  const closeAt = (s, t) => { const base = s * T, term = m.terminal[s]; if (term >= 0 && term <= t) return m.c[base + term] * m.recovery[s]; for (let k = t; k >= 0; k--) if (m.c[base + k] > 0) return m.c[base + k]; return NaN; };
  function lauf(fromT, toT) {
    const sAt = new Map(u.sel.map((x) => [x.t, x.set])); let set = new Set(); const pos = new Map(); let cash = 1, prevEq = 1; const wochen = [], pos2 = [];
    const openAfter = (s, t) => { for (let k = t + 1; k < Math.min(T, t + 6); k++) if (m.o[s * T + k] > 0) return [m.o[s * T + k], k]; return null; };
    const ft = u.sel.findLast((x) => x.t <= fromT); if (ft) set = ft.set;
    const schliesse = (s, p, wert, t) => pos2.push({ r: wert / p.einsatz - 1, wochen: Math.round((t - p.t) / 5) });
    for (let j = 1; j < WE.length; j++) {
      const t0 = WE[j - 1], t1 = WE[j]; if (t1 <= fromT) continue;
      for (const [s, p] of [...pos]) {
        const base = s * T, term = m.terminal[s];
        if (term >= 0 && term <= t1) { const end = m.c[base + term] * m.recovery[s]; p.v *= end / p.ref; cash += p.v; schliesse(s, p, p.v, t1); pos.delete(s); continue; }
        let end = NaN; for (let k = t1; k > t0; k--) if (m.c[base + k] > 0) { end = m.c[base + k]; break; }
        if (end > 0) { p.v *= end / p.ref; p.ref = end; }
      }
      let inv = 0; pos.forEach((p) => (inv += p.v)); const eq = cash + inv; prevEq = eq; wochen.push([D[t1], eq]);
      if (t1 >= toT) break;
      if (sAt.has(t1)) set = sAt.get(t1);
      for (const [s, p] of [...pos]) {
        if (set.has(s)) continue;
        const o = openAfter(s, t1); const v = o ? p.v * (o[0] / p.ref) : p.v, netto = v * (1 - sideBps(m.adv[s * T + t1]) / 1e4);
        cash += netto; schliesse(s, p, netto, t1); pos.delete(s);
      }
      for (const s of set) {
        if (pos.has(s) || pos.size >= TOP) continue;
        const o = openAfter(s, t1); if (!o) continue;
        let iv = 0; pos.forEach((p) => (iv += p.v)); const amt = Math.min(cash, (cash + iv) / TOP); if (amt <= 1e-9) break;
        cash -= amt; pos.set(s, { v: amt * (1 - sideBps(m.adv[s * T + t1]) / 1e4), ref: o[0], einsatz: amt, t: t1, s, kauf: o[0], kaufT: o[1] }); pos2.push({ neu: true, s, kauf: o[0], kaufT: o[1] });
      }
    }
    for (const [s, p] of pos) schliesse(s, p, p.v, toT);   // am Ende offene Positionen zum letzten Wochenschluss
    return { wochen, positionen: pos2.filter((x) => !x.neu), einstiege: pos2.filter((x) => x.neu) };
  }
  const spyW = (fromT, toT) => { const w = []; for (let j = 1; j < WE.length; j++) { const t1 = WE[j]; if (t1 <= fromT) continue; w.push([D[t1], valueAt(bench.SPY, D[t1])]); if (t1 >= toT) break; } return w; };
  const perioden = (w, key) => { const o = new Map(); for (const [d, v] of w) o.set(key(d), v); return o; };
  const ret = (mp) => { const k = [...mp.keys()], r = new Map(); for (let i = 1; i < k.length; i++) r.set(k[i], mp.get(k[i]) / mp.get(k[i - 1]) - 1); return r; };
  const quote = (xs) => xs.length ? +(xs.filter(Boolean).length / xs.length * 100).toFixed(1) : null;
  const mittel = (xs) => xs.length ? +(xs.reduce((q, x) => q + x, 0) / xs.length * 100).toFixed(1) : null;
  const median = (xs) => { if (!xs.length) return null; const z = [...xs].sort((p, q) => p - q); return +(z[Math.floor(z.length / 2)] * 100).toFixed(1); };
  function auswerten(fromT, toT) {
    const L = lauf(fromT, toT), S = spyW(fromT, toT);
    const mD = ret(perioden(L.wochen, (d) => d.slice(0, 7))), mS = ret(perioden(S, (d) => d.slice(0, 7)));
    const jD = ret(perioden([[D[fromT], 1], ...L.wochen], (d) => d.slice(0, 4))), jS = ret(perioden([[D[fromT], valueAt(bench.SPY, D[fromT])], ...S], (d) => d.slice(0, 4)));
    const monate = [...mD.keys()].filter((k) => mS.has(k)), jahre = [...jD.keys()].filter((k) => jS.has(k));
    const roll = []; const ks = [...perioden(L.wochen, (d) => d.slice(0, 7)).keys()], dv = perioden(L.wochen, (d) => d.slice(0, 7)), sv = perioden(S, (d) => d.slice(0, 7));
    for (let i = 12; i < ks.length; i++) if (sv.has(ks[i]) && sv.has(ks[i - 12])) roll.push(dv.get(ks[i]) / dv.get(ks[i - 12]) > sv.get(ks[i]) / sv.get(ks[i - 12]));
    const P = L.positionen.map((p) => p.r), gew = P.filter((x) => x > 0), ver = P.filter((x) => x <= 0);
    const nach = (wo) => { const xs = []; for (const e of L.einstiege) { const t = Math.min(e.kaufT + Math.round(wo * 5), toT); if (t - e.kaufT < wo * 5 * 0.9) continue; const c = closeAt(e.s, t); if (c > 0) xs.push(c / e.kauf - 1); } return xs; };
    const h = { 3: nach(13), 6: nach(26), 12: nach(52) };
    return {
      von: D[fromT], bis: D[toT],
      monate: { anzahl: monate.length, imPlus: quote(monate.map((k) => mD.get(k) > 0)), vorSpy: quote(monate.map((k) => mD.get(k) > mS.get(k))) },
      jahre: { anzahl: jahre.length, vorSpy: quote(jahre.map((k) => jD.get(k) > jS.get(k))), je: Object.fromEntries(jahre.map((k) => [k, [+(jD.get(k) * 100).toFixed(1), +(jS.get(k) * 100).toFixed(1)]])) },
      rollend12MonateVorSpy: quote(roll),
      positionen: { anzahl: P.length, imPlus: quote(P.map((x) => x > 0)), schnittGewinner: mittel(gew), schnittVerlierer: mittel(ver), median: median(P), haltedauerWochenMedian: L.positionen.length ? [...L.positionen.map((p) => p.wochen)].sort((p, q) => p - q)[Math.floor(L.positionen.length / 2)] : null },
      ideenNach: Object.fromEntries(Object.entries(h).map(([k, xs]) => [k + " Monate", { anzahl: xs.length, imPlus: quote(xs.map((x) => x > 0)), median: median(xs) }])),
      rendite: sim(u.sel, null, fromT, toT)
    };
  }
  const res = { pruef: auswerten(from, lockT), gesperrt: auswerten(lockT, last), gesamt: auswerten(from, last) };
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, "ideen-treffer.json"), JSON.stringify({ schema: "vu-technical-ideen-treffer-1", label: "Forschung, nicht zertifiziert", generatedAt: new Date().toISOString(), daten: counts, fingerabdruck: diagnostics.dataFingerprint, abdeckung: u.abdeckung, ergebnis: res }, null, 1));
  console.log("TREFFER " + JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { von: v.von, bis: v.bis, cagr: v.rendite.cagr, maxVerlust: v.rendite.maxVerlust, monate: v.monate, jahre: { anzahl: v.jahre.anzahl, vorSpy: v.jahre.vorSpy }, rollend: v.rollend12MonateVorSpy, positionen: v.positionen, ideenNach: v.ideenNach }]))));
  process.exit(0);
}
/* --elliott (Owner 20.12.2026): Elliott als Zeitpunkt innerhalb der Regel, Varianten E1–E5 (vorab festgelegt, siehe Kopf). */
if (process.argv.includes("--elliott")) {
  const u = selection(true), from = D.findIndex((d) => d >= "2014-01-01"), lockT = ends[ends.length - 1 - SPERRE], last = T - 1, res = {};
  for (const [name, id] of [["Regel", null], ["E1 Aufnahme ohne Abwärtsplan", "E1"], ["E2 Aufnahme nur bei Aufwärtsplan", "E2"], ["E3 E1 + Abgabe bei Abwärtsplan", "E3"], ["E4 E1 + Abgabe unter Ungültig-Marke", "E4"], ["E5 Aufnahme in der Rücksetzer-Zone", "E5"]]) {
    res[name] = { pruef: sim(u.sel, id, from, lockT), gesperrt: sim(u.sel, id, lockT, last) }; log(name, JSON.stringify(res[name].pruef).slice(0, 110), "Zählungen", eCalls);
  }
  res.SPY = { pruef: bm("SPY", from, lockT), gesperrt: bm("SPY", lockT, last) };
  const regel = res.Regel, spyY = res.SPY.pruef.jahre;
  for (const [k, v] of Object.entries(res)) {
    if (!v.pruef.jahre) continue;
    const jr = Object.entries(v.pruef.jahre); v.jahreVorSpy = jr.filter(([y, x]) => x > (spyY[y] ?? Infinity)).length + "/" + jr.length;
    v.jahreNichtSchlechterAlsRegel = jr.filter(([y, x]) => x >= (regel.pruef.jahre[y] ?? -Infinity) - 0.05).length + "/" + jr.length;
    if (k === "Regel" || k === "SPY") continue;
    const dC = v.pruef.cagr - regel.pruef.cagr, dV = v.pruef.maxVerlust - regel.pruef.maxVerlust, mehr = jr.filter(([y, x]) => x >= (regel.pruef.jahre[y] ?? -Infinity) - 0.05).length * 2 > jr.length;
    v.erfolg = ((dC >= -1 && dV >= 5) || dC > 1) && mehr && v.gesperrt.cagr >= regel.gesperrt.cagr - 1;
  }
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, "ideen-elliott.json"), JSON.stringify({ schema: "vu-technical-ideen-elliott-1", label: "Forschung, nicht zertifiziert", generatedAt: new Date().toISOString(), engine: TD.VERSION, daten: counts, fingerabdruck: diagnostics.dataFingerprint, abdeckung: u.abdeckung, pruefAb: D[from], gesperrtAb: D[lockT], zaehlungen: eCalls, ergebnis: res }, null, 1));
  console.log("ELLIOTT " + JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [v.pruef.cagr, v.pruef.maxVerlust, v.pruef.investiert, v.jahreVorSpy, v.jahreNichtSchlechterAlsRegel ?? null, v.gesperrt.cagr, v.gesperrt.maxVerlust, v.erfolg ?? null]]))));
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
