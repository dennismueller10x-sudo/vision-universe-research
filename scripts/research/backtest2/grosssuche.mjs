#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 13 – Großsuche „Vision Universe Supertrader“: Millionen Regel-Varianten, adaptiv im Walk-forward.
 * Forschung, nicht zertifiziert. Protokoll: docs/research/backtest2/PROTOKOLL.md §4p (vor dem ersten Lauf festgelegt).
 *
 * Anlass (Owner 29.11.2026): eine eigene Strategie suchen, mit sehr vielen Varianten, die sich an die Märkte anpasst.
 *
 * Suchraum (alle Kombinationen):
 *   Rang    jede Auswahl von 1 bis 3 der 22 Merkmale (Mittel der Perzentile)                         1.793
 *   Muster  keines oder eines der neun Trader-Muster                                                    10
 *   Plätze  5, 10, 15, 25, 40                                                                            5
 *   Ausstieg 200-Tage-Linie | 25 % nachlaufend | beides | fällt aus dem besten Fünftel des Rangs | Fünftel oder Linie   5
 *   Universum größte 500 | größte 1.000                                                                  2
 *   Marktphase keine | Käufe nur bei SPY über 200-Tage-Linie | Käufe nur bei Marktbreite ≥ 50 %          3
 *   = 2.689.500 Depots, jedes als Depot ohne Zurückstellen (Stufe 9) Monat für Monat mit Kosten gerechnet.
 *
 * Adaptiv („passt sich an“): Für jedes Prüfjahr ab 2018 wird NUR aus den Jahren davor gewählt und dann ein Jahr gehandelt.
 *   A1 beste Rendite aller Vorjahre · A2 beste Rendite der letzten 3 Jahre · A3 beständigste (höchster schlechtester Jahresvorsprung)
 *   A4 Mischung der 100 besten aller Vorjahre · A5 Mischung der 100 besten der letzten 3 Jahre
 * Dazu: Verteilung aller Depots, Bestenliste im Nachhinein, Beständigkeit (was machten die Besten der ersten Hälfte danach?).
 *
 *   node scripts/research/backtest2/grosssuche.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import { monthEnds, loadInputs, parseArgs, forwardReturn, FEATURES } from './merkmale.mjs';
import { crossSections, windowStats } from './faktor-wf.mjs';
import { PATTERN_AT, patternFlags } from './trader-wf.mjs';
import { sideBps } from './engine.mjs';
import { valueAt, bootstrapP } from './search.mjs';

export const VERSION = 'backtest2-grosssuche-1.0.0';
export const R = Object.freeze({ fromYear: 2014, firstTestYear: 2018, splitYear: 2020, trail: 0.25, topShare: 0.2, breadthMin: 0.5, maxParts: 3, switchCost: 0.005, ensemble: 100, trailingYears: 3, pBeat: 0.10 });
export const DIMS = Object.freeze({ pattern: ['NONE', ...Object.keys(PATTERN_AT)], slots: [5, 10, 15, 25, 40], exit: ['SMA200', 'TRAIL', 'BOTH', 'RANK', 'RANK+SMA'], universe: [500, 1000], regime: ['NONE', 'SPY', 'BREADTH'] });
export const RULES_ADAPTIVE = Object.freeze(['A1', 'A2', 'A3', 'A4', 'A5']);
const RULE_NAME = { A1: 'beste Rendite aller Vorjahre', A2: 'beste Rendite der letzten 3 Jahre', A3: 'beständigste (schlechtester Jahresvorsprung am höchsten)', A4: 'Mischung der 100 besten aller Vorjahre', A5: 'Mischung der 100 besten der letzten 3 Jahre' };
const PNAME = { NONE: 'kein Muster', MINERVINI: 'Trendvorlage', TURTLE: '55-Tage-Ausbruch', DARVAS: 'Zweijahreshoch', WEINSTEIN: 'Stufe 2', KULLAMAEGI: 'Kullamägi-Setup', POCKET: 'Pocket Pivot', GAPUP: 'Gap-Up', GRAIL: 'Holy Grail', DARVASBOX: 'Darvas-Kasten' };
const ENAME = { SMA200: '200-Tage-Linie', TRAIL: '25 % nachlaufend', BOTH: 'Linie oder 25 %', RANK: 'fällt aus bestem Fünftel', 'RANK+SMA': 'Fünftel oder Linie' };
const GNAME = { NONE: 'immer', SPY: 'Käufe nur bei SPY über Linie', BREADTH: 'Käufe nur bei breitem Markt' };

/** Alle Auswahlen von 1 bis maxParts Merkmalen (Indizes in FEATURES). */
export function scoreSets(nFeat = FEATURES.length, maxParts = R.maxParts) {
  const out = [];
  const rec = (start, cur) => { if (cur.length) out.push(cur.slice()); if (cur.length === maxParts) return; for (let i = start; i < nFeat; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); } };
  rec(0, []); return out;
}
const L = [DIMS.pattern.length, DIMS.slots.length, DIMS.exit.length, DIMS.universe.length, DIMS.regime.length];
export const PER_SCORE = L.reduce((a, b) => a * b, 1);
export function decode(id, sets) {
  let k = id % PER_SCORE; const sc = Math.floor(id / PER_SCORE);
  const g = k % L[4]; k = (k - g) / L[4]; const u = k % L[3]; k = (k - u) / L[3]; const x = k % L[2]; k = (k - x) / L[2]; const n = k % L[1]; const p = (k - n) / L[1];
  return { score: sc, parts: sets[sc], pattern: p, slots: n, exit: x, universe: u, regime: g };
}
export const localId = (p, n, x, u, g) => (((p * L[1] + n) * L[2] + x) * L[3] + u) * L[4] + g;
export const labelOf = (c) => `${c.parts.map((i) => FEATURES[i][1]).join(' + ')} · ${PNAME[DIMS.pattern[c.pattern]]} · ${DIMS.slots[c.slots]} Titel · Ausstieg ${ENAME[DIMS.exit[c.exit]]} · Top ${DIMS.universe[c.universe]} · ${GNAME[DIMS.regime[c.regime]]}`;

/** Dichte Felder je Monat × Titel, einmal gebaut. */
export function prepare(m, xs, flags, nextT, { rules = R } = {}) {
  const from = xs.findIndex((x) => +x.date.slice(0, 4) >= rules.fromYear), X = xs.slice(from), E = X.length, S = m.S, N = E * S;
  const ret = new Float32Array(N), fee = new Float32Array(N), ok200 = new Uint8Array(N), alive = new Uint8Array(N), rank = new Uint16Array(N).fill(65535);
  const pat = DIMS.pattern.slice(1).map(() => new Uint8Array(N)), spyOk = new Uint8Array(E), breadthOk = new Uint8Array(E), year = new Int16Array(E);
  X.forEach((x, e) => {
    const t = x.t, tn = nextT[from + e], b = e * S; let n = 0, up = 0;
    for (let s = 0; s < S; s++) {
      const i = s * m.T + t, c = m.c[i]; if (!(c > 0)) { fee[b + s] = sideBps(1e6) / 1e4; continue; }
      alive[b + s] = 1; if (c > m.sma200[i]) ok200[b + s] = 1;
      const r = forwardReturn(m, s, t, tn); ret[b + s] = typeof r === 'number' && Number.isFinite(r) ? r : 0;
      fee[b + s] = sideBps(m.adv[i] > 0 ? m.adv[i] : 1e6) / 1e4;
    }
    for (let r = 0; r < x.s.length; r++) { const s = x.s[r]; rank[b + s] = Math.min(65535, x.rank[r]); if (x.rank[r] <= 1000) { n++; if (ok200[b + s]) up++; } }
    DIMS.pattern.slice(1).forEach((p, k) => { const f = flags[p][from + e]; for (let r = 0; r < x.s.length; r++) if (f[r]) pat[k][b + x.s[r]] = 1; });
    spyOk[e] = m.spyOn200[t] === 1 ? 1 : 0; breadthOk[e] = n && up / n >= rules.breadthMin ? 1 : 0;
    /* Jahr des Haltemonats; beim offenen letzten Stichtag (tn === t) das Jahr des Folgemonats */
    year[e] = tn === t ? +x.date.slice(0, 4) + (x.date.slice(5, 7) === '12' ? 1 : 0) : +m.dates[tn].slice(0, 4);
  });
  const years = [...new Set(year)].sort((a, b) => a - b), yIdx = Int16Array.from(year, (y) => years.indexOf(y));
  return { X, E, S, ret, fee, ok200, alive, rank, pat, spyOk, breadthOk, years, yIdx, months: X.map((x) => x.date), inTop: new Uint8Array(N), held: new Uint8Array(S) };
}

/** Je Rang: Kandidatenlisten je (Muster, Universum, Monat), absteigend nach Rang; füllt D.inTop (bestes Fünftel). */
export function prepScore(D, parts, { rules = R } = {}) {
  const { X, E, S } = D, lists = DIMS.pattern.map(() => DIMS.universe.map(() => new Array(E)));
  D.inTop.fill(0);
  for (let e = 0; e < E; e++) {
    const x = X[e], b = e * S, K = x.K, n = x.s.length, key = new Float64Array(n), idx = [];
    for (let r = 0; r < n; r++) { if (!(x.rank[r] <= 1000)) continue; let v = 0; for (const j of parts) v += x.P[r * K + j]; if (v === v) { key[r] = v; idx.push(r); } }
    idx.sort((a, c) => key[c] - key[a] || x.s[a] - x.s[c]);
    const top = Math.floor(idx.length * rules.topShare); for (let k = 0; k < top; k++) D.inTop[b + x.s[idx[k]]] = 1;
    const ord = idx.filter((r) => D.ok200[b + x.s[r]]);
    for (let p = 0; p < DIMS.pattern.length; p++) for (let u = 0; u < DIMS.universe.length; u++) {
      const lim = DIMS.universe[u], f = p ? D.pat[p - 1] : null, out = [];
      for (const r of ord) { const s = x.s[r]; if (x.rank[r] <= lim && (!f || f[b + s])) out.push(s); }
      lists[p][u][e] = Int32Array.from(out);
    }
  }
  return lists;
}

const posS = new Int32Array(64), posV = new Float64Array(64), posP = new Float64Array(64);
/** Ein Depot. Schreibt log(1+r) je Monat in out (Float64Array E). */
export function runOne(D, cand, slots, exit, regime, out, rules = R, snap = null) {
  const { E, S, ret, fee, ok200, alive, inTop, held, spyOk, breadthOk } = D, keep = 1 - rules.trail;
  let cash = 1, n = 0;
  for (let e = 0; e < E; e++) {
    const b = e * S; let eq = cash; for (let i = 0; i < n; i++) eq += posV[i];
    for (let i = n - 1; i >= 0; i--) {
      const s = posS[i], k = b + s;
      const sell = exit === 0 ? !ok200[k] : exit === 1 ? (!alive[k] || posV[i] <= keep * posP[i]) : exit === 2 ? (!ok200[k] || posV[i] <= keep * posP[i]) : exit === 3 ? (!alive[k] || !inTop[k]) : (!ok200[k] || !inTop[k]);
      if (sell) { cash += posV[i] * (1 - fee[k]); held[s] = 0; n--; posS[i] = posS[n]; posV[i] = posV[n]; posP[i] = posP[n]; }
    }
    if (n < slots && (regime === 0 || (regime === 1 ? spyOk[e] : breadthOk[e]))) {
      const list = cand[e], unit = eq / slots;
      for (let q = 0; q < list.length && n < slots && cash > 1e-9; q++) {
        const s = list[q]; if (held[s]) continue;
        const spend = unit < cash ? unit : cash, v = spend * (1 - fee[b + s]);
        cash -= spend; held[s] = 1; posS[n] = s; posV[n] = v; posP[n] = v; n++;
      }
    }
    if (snap && e >= snap.from) { const pos = []; for (let i = 0; i < n; i++) pos.push([posS[i], posV[i] / eq]); snap.rows.push({ e, pos, cash: cash / eq }); }
    let tot = cash; for (let i = 0; i < n; i++) { const v = posV[i] * (1 + ret[b + posS[i]]); posV[i] = v; if (v > posP[i]) posP[i] = v; tot += v; }
    out[e] = Math.log(tot / eq);
  }
  for (let i = 0; i < n; i++) held[posS[i]] = 0;
}

/** Monatsreihe eines einzelnen Depots (für Nachrechnen und Tests). */
export function seriesOf(D, c, lists = null) {
  const ls = lists || prepScore(D, c.parts), out = new Float64Array(D.E);
  runOne(D, ls[c.pattern][c.universe], DIMS.slots[c.slots], c.exit, c.regime, out);
  return Array.from(out, (l) => Math.exp(l) - 1);
}

/** Alle Depots: Jahres-Logrenditen und größter Verlust je Depot. */
export const quantOf = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
export function sweep(D, sets, { log = () => {} } = {}) {
  const Y = D.years.length, nCfg = sets.length * PER_SCORE, yl = new Float32Array(nCfg * Y), dd = new Float32Array(nCfg), out = new Float64Array(D.E);
  const t0 = Date.now();
  sets.forEach((parts, sc) => {
    const lists = prepScore(D, parts);
    for (let p = 0; p < L[0]; p++) for (let u = 0; u < L[3]; u++) { const cand = lists[p][u];
      for (let n = 0; n < L[1]; n++) for (let x = 0; x < L[2]; x++) for (let g = 0; g < L[4]; g++) {
        const id = sc * PER_SCORE + localId(p, n, x, u, g), o = id * Y;
        runOne(D, cand, DIMS.slots[n], x, g, out);
        let cum = 0, peak = 0, worst = 0;
        for (let e = 0; e < D.E; e++) { yl[o + D.yIdx[e]] += out[e]; cum += out[e]; if (cum > peak) peak = cum; else if (cum - peak < worst) worst = cum - peak; }
        dd[id] = Math.exp(worst) - 1;
      } }
    if ((sc + 1) % 100 === 0) log(`Rang ${sc + 1}/${sets.length}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  });
  return { yl, dd, nCfg, Y };
}

export const topK = (score, k) => { const idx = []; let min = -Infinity; /* einfache Auswahl der k größten */
  const n = score.length, arr = new Int32Array(n); let c = 0; for (let i = 0; i < n; i++) if (score[i] === score[i]) arr[c++] = i;
  const a = Array.from(arr.subarray(0, c)); a.sort((x, y) => score[y] - score[x] || x - y); void idx; void min; return a.slice(0, k); };

/** Auswahl je Prüfjahr nur aus Vorjahren. Liefert je Regel und Jahr die gewählten Depots. */
export function adaptive(sw, D, spyYearLog, { rules = R, mask = null, ruleList = RULES_ADAPTIVE, small = 5 } = {}) {
  const { yl, nCfg, Y } = sw, months = new Int16Array(Y); for (let e = 0; e < D.E; e++) months[D.yIdx[e]]++;
  const picks = Object.fromEntries(ruleList.map((r) => [r, []]));
  for (let y = 0; y < Y; y++) {
    if (D.years[y] < rules.firstTestYear) continue;
    const all = new Float32Array(nCfg), tr = new Float32Array(nCfg), worst = new Float32Array(nCfg), lo = Math.max(0, y - rules.trailingYears);
    for (let i = 0; i < nCfg; i++) { let a = 0, t = 0, w = Infinity; for (let k = 0; k < y; k++) { const v = yl[i * Y + k]; a += v; if (k >= lo) t += v; const ex = v - spyYearLog[k]; if (ex < w) w = ex; } if (mask && !mask[i]) { all[i] = tr[i] = worst[i] = NaN; continue; } all[i] = a; tr[i] = t; worst[i] = w; }
    const tA = topK(all, rules.ensemble), tT = topK(tr, rules.ensemble);
    const sel = { A1: () => tA.slice(0, 1), A2: () => tT.slice(0, 1), A3: () => topK(worst, 1), A4: () => tA, A5: () => tT, A6: () => tA.slice(0, small) };
    for (const r of ruleList) picks[r].push({ year: D.years[y], y, ids: sel[r]() });
  }
  return picks;
}

/** Adaptive Regeln nachrechnen: Monatsreihen der gewählten Depots, Kosten für den Wechsel, Vergleich mit SPY. */
export function adaptiveRows(sw, D, sets, spyM, spyYearLog, { rules = R, draws = 4999, mask = null, ruleList = RULES_ADAPTIVE, names = RULE_NAME, log = () => {} } = {}) {
  const cfg = (id) => decode(id, sets);
  const picks = adaptive(sw, D, spyYearLog, { rules, mask, ruleList }), need = new Map();
  for (const r of ruleList) for (const p of picks[r]) for (const id of p.ids) { const sc = Math.floor(id / PER_SCORE); if (!need.has(sc)) need.set(sc, new Set()); need.get(sc).add(id); }
  const series = new Map(); let done = 0;
  for (const [sc, ids] of need) { const lists = prepScore(D, sets[sc]); for (const id of ids) series.set(id, seriesOf(D, cfg(id), lists)); if (++done % 200 === 0) log(`Nachrechnen ${done}/${need.size}`); }
  const testIdx = D.months.map((_, e) => e).filter((e) => D.years[D.yIdx[e]] >= rules.firstTestYear), spyT = testIdx.map((e) => spyM[e]), monthsT = testIdx.map((e) => D.months[e]);
  const rows = ruleList.map((r) => {
    let prev = null; const net = [], chosen = [];
    for (const p of picks[r]) {
      const es = testIdx.filter((e) => D.yIdx[e] === p.y), changed = p.ids.length > 1 || prev !== p.ids[0];
      es.forEach((e, k) => { let v = 0; for (const id of p.ids) v += series.get(id)[e]; v /= p.ids.length; if (k === 0 && changed) v = (1 + v) * (1 - rules.switchCost) - 1; net.push(v); });
      prev = p.ids[0]; chosen.push({ year: p.year, label: p.ids.length > 1 ? `${p.ids.length} Depots, z. B. ${labelOf(cfg(p.ids[0]))}` : labelOf(cfg(p.ids[0])), learnCagr: null, ret: Math.exp(es.reduce((a, e) => { let v = 0; for (const id of p.ids) v += series.get(id)[e]; return a + Math.log(1 + v / p.ids.length); }, 0)) - 1, spy: Math.exp(es.reduce((a, e) => a + Math.log(1 + spyM[e]), 0)) - 1 });
    }
    const st = windowStats(net, spyT, monthsT, monthsT.map((_, i) => i)), p = bootstrapP(net.map((v, i) => v - spyT[i]), draws);
    return { rule: r, name: names[r], ...st, pBootstrap: p, pass: st.excess > 0 && p < rules.pBeat, chosen };
  });
  return { rows, spyT, monthsT };
}

export const ann = (rs) => (rs.length ? Math.exp(rs.reduce((a, r) => a + Math.log(1 + r), 0) / rs.length * 12) - 1 : null);
const quant = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

export function evaluate(D, sets, spyM, { rules = R, draws = 4999, log = () => {} } = {}) {
  const sw = sweep(D, sets, { log }), { yl, dd, nCfg, Y } = sw;
  const spyYearLog = new Float64Array(Y); spyM.forEach((r, e) => { spyYearLog[D.yIdx[e]] += Math.log(1 + r); });
  const nM = D.E, full = new Float32Array(nCfg), first = new Float32Array(nCfg), second = new Float32Array(nCfg);
  const mFirst = D.months.filter((_, e) => D.years[D.yIdx[e]] < rules.splitYear).length, mSecond = nM - mFirst;
  for (let i = 0; i < nCfg; i++) { let a = 0, b = 0; for (let k = 0; k < Y; k++) { if (D.years[k] < rules.splitYear) a += yl[i * Y + k]; else b += yl[i * Y + k]; } full[i] = Math.exp((a + b) / nM * 12) - 1; first[i] = Math.exp(a / mFirst * 12) - 1; second[i] = Math.exp(b / mSecond * 12) - 1; }
  const spyFull = ann(spyM), spyFirst = ann(spyM.filter((_, e) => D.years[D.yIdx[e]] < rules.splitYear)), spySecond = ann(spyM.filter((_, e) => D.years[D.yIdx[e]] >= rules.splitYear));
  const sorted = Float32Array.from(full).sort(), dist = { median: quant(sorted, 0.5), p90: quant(sorted, 0.9), p99: quant(sorted, 0.99), p999: quant(sorted, 0.999), max: sorted[sorted.length - 1],
    aheadOfSpy: full.filter((v) => v > spyFull).length / nCfg, over20: full.filter((v) => v >= 0.2).length, over30: full.filter((v) => v >= 0.3).length, over40: full.filter((v) => v >= 0.4).length };
  const cfg = (id) => decode(id, sets), row = (id) => ({ id, label: labelOf(cfg(id)), cagr: full[id], first: first[id], second: second[id], maxDrawdown: dd[id] });
  const hindsight = topK(full, 10).map(row);
  /* Beständigkeit: die 1.000 Besten der ersten Hälfte – was brachten sie danach? */
  const bestFirst = topK(first, 1000), med = (a) => { const s = Float32Array.from(a).sort(); return s[Math.floor(s.length / 2)]; };
  const persistence = { n: bestFirst.length, firstMedian: med(bestFirst.map((i) => first[i])), secondMedian: med(bestFirst.map((i) => second[i])), secondAll: med(second), spyFirst, spySecond,
    aheadSecond: bestFirst.filter((i) => second[i] > spySecond).length / bestFirst.length, bothHalvesAhead: (() => { let c = 0; for (let i = 0; i < nCfg; i++) if (first[i] > spyFirst && second[i] > spySecond) c++; return c / nCfg; })(),
    bestFirstExample: bestFirst.slice(0, 5).map(row) };
  const { rows: adaptiveRows_, spyT, monthsT } = adaptiveRows(sw, D, sets, spyM, spyYearLog, { rules, draws, log });
  return { window: [D.months[0], D.months.at(-1)], months: nM, configs: nCfg, scores: sets.length, spy: { full: spyFull, first: spyFirst, second: spySecond, test: ann(spyT) }, dist, hindsight, persistence, adaptive: adaptiveRows_, proven: adaptiveRows_.some((a) => a.pass), testWindow: [monthsT[0], monthsT.at(-1)] };
}

const pct = (x) => (x == null || !Number.isFinite(x) ? '–' : (x * 100).toFixed(1).replace('.', ',') + ' %');
const pp = (x) => (x == null || !Number.isFinite(x) ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace('.', ',') + ' Pp');
const p3 = (x) => (x == null ? '–' : x.toFixed(3).replace('.', ','));
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function report(res) {
  const e = res.result, d = e.dist, ps = e.persistence;
  const T = ['# Großsuche „Vision Universe Supertrader“ (Backtest 2.0, Stufe 13)' + (res.smoke ? ' – RAUCHTEST, kein Ergebnis' : ''), '',
    `**Forschung, nicht zertifiziert.** Nur für den Owner. ${e.window[0]} bis ${e.window[1]} (${e.months} Monate); Kosten abgezogen; delistete Titel enthalten. **${num(e.configs)} Depots** (${num(e.scores)} Ränge × ${PER_SCORE} Einstellungen). SPY ${pct(e.spy.full)} p. a. Datenstand-Fingerabdruck \`${res.dataFingerprint}\`.`, '',
    `**Urteil: ${e.proven ? 'mindestens eine adaptive Regel besteht (Vorsprung zu SPY, p < 0,10)' : 'keine adaptive Regel besteht'}.**`, '',
    '## 1. Im Nachhinein: Was war das Beste von allen?', '',
    `Verteilung der Rendite p. a. über alle Depots: Median ${pct(d.median)}, bestes Zehntel ab ${pct(d.p90)}, bestes Hundertstel ab ${pct(d.p99)}, bestes Tausendstel ab ${pct(d.p999)}, Maximum ${pct(d.max)}. Vor SPY: ${pct(d.aheadOfSpy)} der Depots. Mindestens 20 %: ${num(d.over20)}, mindestens 30 %: ${num(d.over30)}, mindestens 40 %: ${num(d.over40)}.`, '',
    '| Depot (Bestenliste im Nachhinein) | Rendite p. a. | 2014–2019 | ab 2020 | max. Verlust |', '|---|---|---|---|---|'];
  for (const r of e.hindsight) T.push(`| ${r.label} | ${pct(r.cagr)} | ${pct(r.first)} | ${pct(r.second)} | ${pct(r.maxDrawdown)} |`);
  T.push('', '## 2. Beständigkeit: Was machten die Besten der ersten Hälfte danach?', '',
    `Die ${num(ps.n)} besten Depots aus 2014–2019 (Median dort ${pct(ps.firstMedian)} p. a., SPY ${pct(ps.spyFirst)}) brachten ab 2020 im Median **${pct(ps.secondMedian)} p. a.** (SPY ${pct(ps.spySecond)}, Median aller Depots ${pct(ps.secondAll)}). ${pct(ps.aheadSecond)} von ihnen lagen ab 2020 vor SPY. Von allen Depots lagen ${pct(ps.bothHalvesAhead)} in beiden Hälften vor SPY.`, '',
    '| Die fünf Besten aus 2014–2019 | 2014–2019 | ab 2020 | max. Verlust |', '|---|---|---|---|');
  for (const r of ps.bestFirstExample) T.push(`| ${r.label} | ${pct(r.first)} | ${pct(r.second)} | ${pct(r.maxDrawdown)} |`);
  T.push('', `## 3. Adaptiv: jedes Jahr neu gewählt, nur aus den Vorjahren (${e.testWindow[0].slice(0, 7)} bis ${e.testWindow[1].slice(0, 7)}, SPY ${pct(e.spy.test)} p. a.)`, '',
    '| Regel | Rendite p. a. | vs. SPY | max. Verlust | Jahre vor SPY | p | bestanden |', '|---|---|---|---|---|---|---|');
  for (const a of e.adaptive) T.push(`| ${a.rule}: ${a.name} | ${pct(a.cagr)} | ${pp(a.excess)} | ${pct(a.maxDrawdown)} | ${a.yearsAhead}/${a.years} | ${p3(a.pBootstrap)} | ${a.pass ? 'ja' : 'nein'} |`);
  for (const a of e.adaptive) { T.push('', `### ${a.rule}: gewählte Depots je Jahr`, '', '| Jahr | gewählt (nur aus Vorjahren) | Ergebnis im Jahr | SPY |', '|---|---|---|---|'); for (const c of a.chosen) T.push(`| ${c.year} | ${c.label} | ${pct(c.ret)} | ${pct(c.spy)} |`); }
  T.push('', '## Lesehilfe', '',
    '- Abschnitt 1 ist die Bestenliste im Nachhinein. Aus Millionen Versuchen sieht der beste immer überragend aus; das ist kein Beleg.',
    '- Abschnitt 2 und 3 sind die ehrliche Probe: Regeln, die nur mit dem Wissen von damals gewählt wurden. Nur diese Zahlen lassen sich auf die Zukunft übertragen.',
    '- Wechselkosten adaptiv: 0,5 % bei jedem Wechsel des Depots (Mischungen: jedes Jahr).');
  return T.join('\n') + '\n';
}

async function main() {
  const a = parseArgs(process.argv);
  const { m, bench, diagnostics, bundleOf } = loadInputs(a);
  const xs = crossSections(m, bundleOf), flags = patternFlags(m, xs);
  const endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]), nextT = xs.map((x) => endsT[ends.indexOf(x.date) + 1]);
  const D = prepare(m, xs, flags, nextT), spyM = D.months.map((d) => valueAt(bench.SPY, ends[ends.indexOf(d) + 1]) / valueAt(bench.SPY, d) - 1);
  const sets = a.smoke ? scoreSets(FEATURES.length, 1) : scoreSets();
  const result = evaluate(D, sets, spyM, { log: (s) => console.error(s) });
  const res = { schema: VERSION, label: 'Forschung, nicht zertifiziert', smoke: !!a.smoke, dataFingerprint: diagnostics.dataFingerprint, result };
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'grosssuche.json'), JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(a.out, 'GROSSSUCHE.md'), report(res));
  console.log(report(res));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
