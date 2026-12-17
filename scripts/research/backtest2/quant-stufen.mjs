#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 15 – Quant-Score in Stufen: Liefern hohe Scores die besseren Aktien? Und was brächte ein umgebauter Score?
 * Forschung, nicht zertifiziert. Protokoll: docs/research/backtest2/PROTOKOLL.md §4y (vor dem ersten Lauf festgelegt).
 *
 * Anlass (Owner 06.12.2026): Ein hoher Quant-Score soll im Rückblick die besten Aktien treffen; wenn nicht, den Score umbauen.
 *
 * Scores (je Monat als Perzentil 0–100 unter den 1.000 größten Titeln):
 *   Q0  Quant-Score heute (Näherung quant-v2.4.1 aus den vorliegenden Bausteinen, ohne Revisionen)
 *   je Faktorblock einzeln: Momentum, Qualität, Wachstum, Bewertung, Profitabilität, Risiko
 *   B3  fest: Momentum + Bruttogewinn je Bilanzsumme + Rückkäufe (Stufe 8)
 *   G1  gelernt auf den sechs Blöcken: Gewicht = bisheriger mittlerer Zusammenhang mit der Folgerendite, nur aus Monaten davor
 *   G2  gelernt auf den 22 Merkmalen, sonst wie G1
 *   G3  im Nachhinein angepasst (Gewichte aus dem ganzen Zeitraum) – zeigt die Obergrenze, ist nicht übertragbar
 * Stufe 16 (Protokoll §4z, 06.12.2026): Q0 trägt die Gewichte von quant-v2.4.1; im Produkt gilt seit 22.11.2026 quant-v2.5.0.
 *   Q25  Quant-Score heute: Blockgewichte von quant-v2.5.0 (ohne Revisionen), Bausteine wie Q0
 *   B3F  wie B3, aber rechenbar mit zwei von drei Bausteinen; fehlt der Bruttogewinn, steht die Eigenkapitalrendite an seiner Stelle
 *   S1   gelernt auf den sechs Blöcken nach Stufenrendite: Gewicht = bisheriger mittlerer Abstand oberstes minus unterstes Fünftel
 *   S2   gelernt auf den 22 Merkmalen nach Stufenrendite, sonst wie S1
 *   S3   wie S2, aber im Nachhinein angepasst – Obergrenze, nicht übertragbar
 * Stufen: 80–100, 60–80, 40–60, 20–40, 0–20. Je Stufe das gleich gewichtete Depot, monatlich neu.
 * Kennzahlen: Rendite je Stufe, oberste Stufe nach Kosten gegen SPY, Abstand oben–unten, Trefferquote
 * (Anteil der besten 10 % der Aktien der folgenden 12 Monate, die in der obersten Stufe lagen; Zufall wäre 20 %), Abdeckung der Daten.
 *
 * Stufe 17 (Protokoll §4ab, 17.12.2026): Die App veröffentlicht nicht den gewichteten Score, sondern den Gesamtwert (Durchschnitt).
 *   PM   Gesamtwert wie in der App: gleich gewichteter Durchschnitt der sechs Blöcke, ab vier belegten Blöcken (Näherung vu-profile-mean-1.0.0)
 *   Zusätzlich dieselben Stufen für PM und Q25 auf dem breiten Universum (größte 3.600 statt 1.000), weil die Rangliste alle bewerteten Aktien zeigt.
 *
 *   node scripts/research/backtest2/quant-stufen.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import { monthEnds, loadInputs, parseArgs, FEATURES, pctRank, UNIVERSE } from './merkmale.mjs';
import { crossSections, windowStats, QUANT_APPROX, SIGNALS } from './faktor-wf.mjs';
import { sideBps } from './engine.mjs';
import { valueAt, bootstrapP } from './search.mjs';

export const VERSION = 'backtest2-quant-stufen-1.2.0';
/** Stufe 17 (Protokoll §4ab): breites Universum wie die Rangliste der App (statt der 1.000 größten). */
export const WIDE = Object.freeze({ maxRank: 3600 });
export const R = Object.freeze({ fromYear: 2014, learnMonths: 36, bands: [0.8, 0.6, 0.4, 0.2, 0], minWeight: 0.6, winnersShare: 0.1, horizon: 12, pBeat: 0.10 });
/** Blockgewichte von quant-v2.5.0 (quant/methodology/quant-v2.json, factorWeights); Revisionen fehlen hier. */
export const WEIGHTS_V25 = Object.freeze({ momentum: 0.3825, quality: 0.085, growth: 0.0425, value: 0.0425, profitability: 0.255, risk: 0.0425 });
const BLOCK_NAME = { momentum: 'Momentum', quality: 'Qualität', growth: 'Wachstum', value: 'Bewertung', profitability: 'Profitabilität', risk: 'Risiko' };
export const BLOCKS = Object.freeze(Object.keys(QUANT_APPROX));
const FI = Object.fromEntries(FEATURES.map((f, i) => [f[0], i])), QCOL = SIGNALS.findIndex((s) => s[0] === 'quantApprox');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const P = (x, r, j) => { const v = x.P[r * x.K + j]; return v === v ? v : null; };

/** Blockwerte je Zeile: gewichtetes Mittel der vorliegenden Bausteine des Blocks. */
export function blockColumns(x) {
  const n = x.s.length;
  return BLOCKS.map((b) => Array.from({ length: n }, (_, r) => { let pw = 0, pv = 0; for (const [p, cw] of QUANT_APPROX[b][1]) { const v = P(x, r, FI[p]); if (v != null) { pw += cw; pv += cw * v; } } return pw > 0 ? pv / pw : null; }));
}
export const featureColumns = (x) => FEATURES.map((_, j) => Array.from({ length: x.s.length }, (_, r) => P(x, r, j)));
/** Rangzusammenhang (Spearman) zwischen Wert und Folgerendite über die Zeilen mit Wert. */
export function rankIc(col, rr) {
  const a = [], b = []; for (let r = 0; r < col.length; r++) if (col[r] != null) { a.push(col[r]); b.push(rr[r]); }
  if (a.length < 30) return null;
  const pa = pctRank(a), pb = pctRank(b), n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += pa[i]; mb += pb[i]; } ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const u = pa[i] - ma, v = pb[i] - mb; sab += u * v; saa += u * u; sbb += v * v; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
}
/** Gewichte = positiver Teil des mittleren Zusammenhangs, auf Summe 1; ohne positiven Wert gleiche Gewichte. */
export function weightsFrom(sum, cnt) {
  const w = sum.map((s, i) => (cnt[i] ? Math.max(0, s / cnt[i]) : 0)), t = w.reduce((a, c) => a + c, 0);
  return t > 0 ? w.map((v) => v / t) : w.map(() => 1 / w.length);
}
/** Gewichtetes Mittel der Spalten; nur Zeilen, bei denen mindestens minWeight des Gewichts belegt ist. Ergebnis als Perzentil. */
export function combine(cols, w, minWeight = R.minWeight) {
  const n = cols[0].length;
  return pctRank(Array.from({ length: n }, (_, r) => { let sw = 0, sv = 0; for (let k = 0; k < cols.length; k++) { const v = cols[k][r]; if (v != null && w[k] > 0) { sw += w[k]; sv += w[k] * v; } } return sw >= minWeight ? sv / sw : null; }));
}
/** Abstand oberstes minus unterstes Fünftel (mittlere Folgerendite) einer Spalte; null bei zu wenig Zeilen. */
export function quintileSpread(col, r) {
  const idx = []; for (let i = 0; i < col.length; i++) if (col[i] != null) idx.push(i);
  if (idx.length < 30) return null;
  idx.sort((a, b) => col[b] - col[a] || a - b); const k = Math.floor(idx.length / 5); let top = 0, bot = 0;
  for (let i = 0; i < k; i++) { top += r[idx[i]]; bot += r[idx[idx.length - 1 - i]]; }
  return (top - bot) / k;
}
const bandOf = (v, bands) => { for (let k = 0; k < bands.length; k++) if (v >= bands[k]) return k; return bands.length - 1; };

export function study(xs0, spyM0, { rules = R, draws = 4999, only = null } = {}) {
  const from = xs0.findIndex((x) => +x.date.slice(0, 4) >= rules.fromYear), xs = xs0.slice(from), spyM = spyM0.slice(from), E = xs.length, NB = rules.bands.length;
  const allNames = ['Q25', 'PM', 'Q0', ...BLOCKS, 'B3', 'B3F', 'S1', 'S2', 'S3', 'G1', 'G2', 'G3'], names = only ? allNames.filter((k) => only.includes(k)) : allNames;
  const label = { PM: 'Gesamtwert der App (Durchschnitt der sechs Blöcke, ab vier belegten)', Q25: 'Quant-Score heute (quant-v2.5.0, Näherung)', Q0: 'Quant-Score alt (quant-v2.4.1, Näherung)', B3F: 'Momentum + Profitabilität + Rückkäufe (fest, mit Ersatz bei Lücken)', S1: 'gelernt nach Stufenrendite, sechs Blöcke', S2: 'gelernt nach Stufenrendite, 22 Merkmale', S3: 'Stufenrendite im Nachhinein angepasst (nicht übertragbar)', B3: 'Momentum + Bruttogewinn/Bilanz + Rückkäufe (fest)', G1: 'gelernt auf den sechs Blöcken', G2: 'gelernt auf den 22 Merkmalen', G3: 'im Nachhinein angepasst (nicht übertragbar)', ...BLOCK_NAME };
  /* 1. Spalten und Zusammenhang je Monat */
  const blocks = xs.map(blockColumns), feats = xs.map(featureColumns), rr = xs.map((x) => pctRank(Array.from(x.r)));
  const icB = blocks.map((cols, e) => cols.map((c) => rankIc(c, rr[e]))), icF = feats.map((cols, e) => cols.map((c) => rankIc(c, rr[e])));
  const acc = (ics, upto) => { const K = ics[0].length, sum = new Array(K).fill(0), cnt = new Array(K).fill(0); for (let e = 0; e < upto; e++) for (let k = 0; k < K; k++) if (ics[e][k] != null) { sum[k] += ics[e][k]; cnt[k]++; } return [sum, cnt]; };
  const wAllB = weightsFrom(...acc(icB, E)), wAllF = weightsFrom(...acc(icF, E));
  const spB = blocks.map((cols, e) => cols.map((c) => quintileSpread(c, xs[e].r))), spF = feats.map((cols, e) => cols.map((c) => quintileSpread(c, xs[e].r)));
  const wAllSF = weightsFrom(...acc(spF, E)), w25 = BLOCKS.map((b) => WEIGHTS_V25[b]);
  /* 2. Scores je Monat; gelernte Gewichte nur aus Monaten davor (der Zusammenhang des Monats e ist erst am Ende von e bekannt) */
  const scores = {}, weightsLast = {}; for (const k of allNames) scores[k] = new Array(E).fill(null);
  for (let e = 0; e < E; e++) {
    const x = xs[e], n = x.s.length;
    scores.Q0[e] = Array.from({ length: n }, (_, r) => P(x, r, QCOL));
    BLOCKS.forEach((b, k) => { scores[b][e] = pctRank(blocks[e][k]); });
    scores.B3[e] = combine([feats[e][FI.momentum12_1], feats[e][FI.gpa], feats[e][FI.buyback]], [1 / 3, 1 / 3, 1 / 3], 0.99);
    scores.G3[e] = combine(feats[e], wAllF);
    scores.Q25[e] = combine(blocks[e], w25);
    scores.PM[e] = combine(blocks[e], BLOCKS.map(() => 1 / BLOCKS.length), 0.6);
    /* Ersatz: fehlt der Bruttogewinn je Bilanzsumme, zählt die Eigenkapitalrendite; rechenbar ab zwei von drei Bausteinen */
    const prof = feats[e][FI.gpa].map((v, r) => (v != null ? v : feats[e][FI.roe][r]));
    scores.B3F[e] = combine([feats[e][FI.momentum12_1], prof, feats[e][FI.buyback]], [1 / 3, 1 / 3, 1 / 3], 0.6);
    scores.S3[e] = combine(feats[e], wAllSF);
    if (e >= rules.learnMonths) { const wB = weightsFrom(...acc(icB, e)), wF = weightsFrom(...acc(icF, e)); scores.G1[e] = combine(blocks[e], wB); scores.G2[e] = combine(feats[e], wF); weightsLast.G1 = wB; weightsLast.G2 = wF;
      const sB = weightsFrom(...acc(spB, e)), sF = weightsFrom(...acc(spF, e)); scores.S1[e] = combine(blocks[e], sB); scores.S2[e] = combine(feats[e], sF); weightsLast.S1 = sB; weightsLast.S2 = sF; }
  }
  /* 3. Sieger der folgenden 12 Monate je Stichtag (Verkettung der Monatsrenditen, solange der Titel im Universum bleibt) */
  const rowOf = xs.map((x) => new Map(Array.from(x.s, (s, r) => [s, r])));
  const winners = xs.map((x, e) => { if (e + rules.horizon > E) return null; const tot = Array.from(x.s, (s, r) => { let v = 1 + x.r[r]; for (let h = 1; h < rules.horizon; h++) { const q = rowOf[e + h].get(s); if (q == null) break; v *= 1 + xs[e + h].r[q]; } return v - 1; });
    const cut = [...tot].sort((a, b) => b - a)[Math.max(0, Math.floor(tot.length * rules.winnersShare) - 1)]; return tot.map((v) => v >= cut); });
  /* 4. Stufen-Depots auf dem gemeinsamen Prüffenster (ab dem ersten Monat mit gelernten Gewichten) */
  const t0 = rules.learnMonths, idx = []; for (let e = t0; e < E; e++) idx.push(e);
  const months = idx.map((e) => xs[e].date), spy = idx.map((e) => spyM[e]);
  const rows = names.map((k) => {
    const band = Array.from({ length: NB }, () => []), topNet = [], cover = []; let prev = new Set(), hit = 0, hit2 = 0, win = 0, avgN = 0;
    for (const e of idx) {
      const x = xs[e], sc = scores[k][e], sum = new Array(NB).fill(0), cnt = new Array(NB).fill(0), top = new Set(); let have = 0, fee = 0;
      for (let r = 0; r < x.s.length; r++) { const v = sc[r]; if (v == null) continue; have++; const b = bandOf(v, rules.bands); sum[b] += x.r[r]; cnt[b]++; if (b === 0) top.add(x.s[r]); }
      for (let b = 0; b < NB; b++) band[b].push(cnt[b] ? sum[b] / cnt[b] : 0);
      /* Kosten der obersten Stufe: Zu- und Abgänge je 1/n, Satz je Titel nach Handelsumsatz */
      const n = top.size || 1; for (let r = 0; r < x.s.length; r++) { const s = x.s[r], inNow = top.has(s), inPrev = prev.has(s); if (inNow !== inPrev) fee += sideBps(x.adv[r] > 0 ? x.adv[r] : 1e6) / 1e4 / n; }
      topNet.push(band[0].at(-1) - fee); prev = top; cover.push(have / x.s.length); avgN += top.size;
      const w = winners[e]; if (w) for (let r = 0; r < x.s.length; r++) if (w[r] && sc[r] != null) { win++; if (sc[r] >= rules.bands[0]) hit++; if (sc[r] >= rules.bands[1]) hit2++; }
    }
    const ann = (a) => Math.exp(a.reduce((s, r) => s + Math.log(1 + r), 0) / a.length * 12) - 1, bandCagr = band.map(ann);
    const st = windowStats(topNet, spy, months, months.map((_, i) => i)), p = bootstrapP(topNet.map((v, i) => v - spy[i]), draws);
    return { key: k, label: label[k], bandCagr, monotone: bandCagr.every((v, i) => i === 0 || v <= bandCagr[i - 1]), spread: bandCagr[0] - bandCagr[NB - 1], top: { ...st, pBootstrap: p, names: avgN / idx.length },
      capture: win ? hit / win : null, capture2: win ? hit2 / win : null, coverage: cover.reduce((a, c) => a + c, 0) / cover.length, notable: st.excess > 0 && p < rules.pBeat };
  });
  /* 5. Abdeckung der Bausteine und Gewichte */
  const coverage = FEATURES.map(([k, name], j) => { let have = 0, all = 0; for (const e of idx) { const x = xs[e]; all += x.s.length; for (let r = 0; r < x.s.length; r++) if (P(x, r, j) != null) have++; } return { key: k, name, share: have / all, inQuant: BLOCKS.some((b) => QUANT_APPROX[b][1].some(([p]) => p === k)) }; });
  const icMean = (ics) => { const [s, c] = acc(ics.slice(t0), E - t0); return s.map((v, i) => (c[i] ? v / c[i] : null)); };
  return { window: [months[0], months.at(-1)], months: months.length, spy: Math.exp(spy.reduce((s, r) => s + Math.log(1 + r), 0) / spy.length * 12) - 1, rows, coverage,
    quantWeights: BLOCKS.map((b) => ({ block: BLOCK_NAME[b], weight: QUANT_APPROX[b][0], weight25: WEIGHTS_V25[b] })), spreadBlocks: (() => { const [sm, c] = acc(spB.slice(t0), E - t0); return sm.map((v, i) => (c[i] ? v / c[i] : null)); })(), spreadFeatures: (() => { const [sm, c] = acc(spF.slice(t0), E - t0); return sm.map((v, i) => (c[i] ? v / c[i] : null)); })(), icBlocks: BLOCKS.map((b, i) => ({ block: BLOCK_NAME[b], ic: icMean(icB)[i] })),
    icFeatures: FEATURES.map(([, name], i) => ({ name, ic: icMean(icF)[i] })), learned: { S1: BLOCKS.map((b, i) => ({ name: BLOCK_NAME[b], weight: weightsLast.S1?.[i] ?? null })), S2: FEATURES.map(([, name], i) => ({ name, weight: weightsLast.S2?.[i] ?? null })), S3: FEATURES.map(([, name], i) => ({ name, weight: wAllSF[i] })), G1: BLOCKS.map((b, i) => ({ name: BLOCK_NAME[b], weight: weightsLast.G1?.[i] ?? null })), G2: FEATURES.map(([, name], i) => ({ name, weight: weightsLast.G2?.[i] ?? null })), G3: FEATURES.map(([, name], i) => ({ name, weight: wAllF[i] })) }, wAllB };
}

const pct = (x) => (x == null || !Number.isFinite(x) ? '–' : (x * 100).toFixed(1).replace('.', ',') + ' %');
const pp = (x) => (x == null || !Number.isFinite(x) ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace('.', ',') + ' Pp');
const f3 = (x) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(3).replace('.', ','));
export function report(res) {
  const e = res.result, q = e.rows.find((r) => r.key === 'Q25'), T = ['# Quant-Score in Stufen (Backtest 2.0, Stufe 15 und 16)' + (res.smoke ? ' – RAUCHTEST, kein Ergebnis' : ''), '',
    `**Forschung, nicht zertifiziert.** Nur für den Owner. ${e.window[0]} bis ${e.window[1]} (${e.months} Monate), die 1.000 größten Titel, delistete enthalten. SPY ${pct(e.spy)} p. a. Datenstand-Fingerabdruck \`${res.dataFingerprint}\`.`, '',
    `**Kurz: Quant-Score heute (quant-v2.5.0), Stufe 80–100: ${pct(q.top.cagr)} p. a. nach Kosten (${pp(q.top.excess)} zu SPY, p ${f3(q.top.pBootstrap)}); Stufe 0–20: ${pct(q.bandCagr.at(-1))}. Trefferquote ${pct(q.capture)} (Zufall 20 %).**`, '',
    '## 1. Rendite je Score-Stufe (gleich gewichtet, monatlich neu, vor Kosten)', '', '| Score | 80–100 | 60–80 | 40–60 | 20–40 | 0–20 | oben minus unten | geordnet |', '|---|---|---|---|---|---|---|---|'];
  for (const r of e.rows) T.push(`| ${r.label} | ${r.bandCagr.map(pct).join(' | ')} | ${pp(r.spread)} | ${r.monotone ? 'ja' : 'nein'} |`);
  T.push('', '## 2. Oberste Stufe (80–100) nach Kosten gegen SPY', '', '| Score | Rendite p. a. | vs. SPY | max. Verlust | Jahre vor SPY | p | Titel im Mittel | Trefferquote 80–100 | Trefferquote 60–100 | Daten vorhanden |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const r of e.rows) T.push(`| ${r.label} | ${pct(r.top.cagr)} | ${pp(r.top.excess)} | ${pct(r.top.maxDrawdown)} | ${r.top.yearsAhead}/${r.top.years} | ${f3(r.top.pBootstrap)} | ${Math.round(r.top.names)} | ${pct(r.capture)} | ${pct(r.capture2)} | ${pct(r.coverage)} |`);
  T.push('', '## 3. Gewichte: heute und gelernt', '', '| Block | Gewicht v2.4.1 | Gewicht v2.5.0 (heute) | Abstand oben–unten je Monat | Rangzusammenhang | gelernt nach Stufenrendite (S1) | gelernt nach Rang (G1) |', '|---|---|---|---|---|---|---|');
  e.quantWeights.forEach((w, i) => T.push(`| ${w.block} | ${pct(w.weight)} | ${pct(w.weight25)} | ${pp(e.spreadBlocks[i])} | ${f3(e.icBlocks[i].ic)} | ${pct(e.learned.S1[i].weight)} | ${pct(e.learned.G1[i].weight)} |`));
  T.push('', '| Merkmal | im Quant-Score | Daten vorhanden | Abstand oben–unten je Monat | Rangzusammenhang | gelernt nach Stufenrendite (S2) | im Nachhinein (S3) |', '|---|---|---|---|---|---|---|');
  e.coverage.forEach((c, i) => T.push(`| ${c.name} | ${c.inQuant ? 'ja' : 'nein'} | ${pct(c.share)} | ${pp(e.spreadFeatures[i])} | ${f3(e.icFeatures[i].ic)} | ${pct(e.learned.S2[i].weight)} | ${pct(e.learned.S3[i].weight)} |`));
  if (res.wide) { const w = res.wide;
    T.push('', `## 4. Breites Universum wie die Rangliste der App (größte ${res.wideMaxRank}, im Mittel ${Math.round(w.rows[0].top.names * 5)} Titel mit Wert; SPY ${pct(w.spy)})`, '', '| Score | 80–100 | 60–80 | 40–60 | 20–40 | 0–20 | oben minus unten | geordnet | oben nach Kosten | vs. SPY | p | max. Verlust | Jahre vor SPY |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of w.rows) T.push(`| ${r.label} | ${r.bandCagr.map(pct).join(' | ')} | ${pp(r.spread)} | ${r.monotone ? 'ja' : 'nein'} | ${pct(r.top.cagr)} | ${pp(r.top.excess)} | ${f3(r.top.pBootstrap)} | ${pct(r.top.maxDrawdown)} | ${r.top.yearsAhead}/${r.top.years} |`); }
  T.push('', '## Lesehilfe', '',
    '- Die Näherung deckt 85 % der Gewichte des Quant-Scores ab; Schätzungsrevisionen fehlen, weil es dafür keine Stände von damals gibt.',
    '- „Zusammenhang“ ist der mittlere Rangzusammenhang zwischen Wert und Rendite des Folgemonats (0 = keiner; 0,02 bis 0,05 gilt als brauchbar).',
    '- Trefferquote: Anteil der besten 10 % der Aktien der folgenden 12 Monate, die am Stichtag in der Stufe lagen. Zufall wäre 20 % (80–100) bzw. 40 % (60–100).',
    '- S1, S2, G1 und G2 lernen nur aus Monaten davor und sind damit übertragbar. S3 und G3 kennen den ganzen Zeitraum und zeigen nur, was Anpassen an die Vergangenheit höchstens vortäuscht.',
    '- „Abstand oben–unten je Monat“: mittlere Monatsrendite des obersten minus des untersten Fünftels.');
  return T.join('\n') + '\n';
}

async function main() {
  const a = parseArgs(process.argv);
  const { m, bench, diagnostics, bundleOf } = loadInputs(a);
  const xs = crossSections(m, bundleOf), endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]);
  const spyM = xs.map((x) => valueAt(bench.SPY, ends[ends.indexOf(x.date) + 1]) / valueAt(bench.SPY, x.date) - 1);
  const result = study(xs, spyM);
  /* Stufe 17: dieselben Stufen auf dem breiten Universum, nur für den Gesamtwert der App und den gewichteten Score */
  const xw = crossSections(m, bundleOf, { universe: { ...UNIVERSE, ...WIDE } });
  const spyW = xw.map((x) => valueAt(bench.SPY, ends[ends.indexOf(x.date) + 1]) / valueAt(bench.SPY, x.date) - 1);
  const wide = study(xw, spyW, { only: ['PM', 'Q25'] });
  const res = { schema: VERSION, label: 'Forschung, nicht zertifiziert', smoke: !!a.smoke, dataFingerprint: diagnostics.dataFingerprint, result, wide, wideMaxRank: WIDE.maxRank };
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'quant-stufen.json'), JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(a.out, 'QUANT-STUFEN.md'), report(res));
  console.log(report(res));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
