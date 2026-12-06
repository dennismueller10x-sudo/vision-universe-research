#!/usr/bin/env node
/**
 * Faktor-Monitor vorwärts: wie gut trennt jeder Quant-Faktor allein die Gewinner des Folgemonats? Forschung, nicht zertifiziert.
 * Regel und Klartext: docs/quant/MODELLPFLEGE.md. Teil des Monitors, der ohne Zutun mitläuft: Er liest nur die unveränderlichen
 * Faktor-Snapshots (quant/data/product/factor-evidence-history) und die veröffentlichten Tagesschlüsse (quant/data/market/discover-series),
 * schreibt nichts ins Repository und lässt sich jederzeit wiederholen:
 *
 *   node scripts/research/vorwaerts/faktor-monitor.mjs [--out datei.json]
 *
 * Je Monat (erster Snapshot des Monats, Einstieg und Ausstieg wie §4d) und Faktor: Rangkorrelation (IC) zwischen Faktor-Score und
 * Monatsrendite aller Titel mit Score und Kurs, dazu das obere Fünftel nach Kosten gegen SPY. Rollierend über 12, 24 und 36 Monate,
 * sobald so viele Monate vorliegen. Die Halbjahresprüfung (30.06./31.12.) liest diese Werte neben der Langzeitprüfung
 * (scripts/research/quantscore/variant-pit.cjs --set monitor).
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadSnapshots, series, closeOnOrBefore, closeAfter, evaluate } from './forward.mjs';

export const FACTORS = ['quality', 'growth', 'momentum', 'value', 'profitability', 'risk'];
export const SINGLE = Object.freeze(Object.fromEntries(FACTORS.map((f) => [f, { [f]: 1 }])));
export const WINDOWS = [12, 24, 36];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export function spearman(a, b) {
  const rank = (v) => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Array(v.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  if (a.length < 3) return null;
  const ra = rank(a), rb = rank(b), ma = mean(ra), mb = mean(rb);
  let n = 0, da = 0, db = 0; for (let i = 0; i < ra.length; i++) { n += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : null;
}

/** IC je Monat und Faktor; Einstieg/Ausstieg wie evaluate() (erster Handelstag nach dem Snapshot). */
export function monthlyIc(snaps, priceOf, spy) {
  const out = [];
  for (let m = 0; m + 1 < snaps.length; m++) {
    const e0 = closeAfter(spy, snaps[m].asOf), e1 = closeAfter(spy, snaps[m + 1].asOf);
    if (!e0 || !e1) continue;
    const ret = new Map();
    for (const t of Object.keys(snaps[m].rows)) {
      const p = priceOf(t); const a = p && closeOnOrBefore(p, e0.date), b = p && closeOnOrBefore(p, e1.date);
      if (a && b && a.date === e0.date) ret.set(t, b.close / a.close - 1);
    }
    const ic = {};
    for (const f of FACTORS) {
      const xs = [], ys = [];
      for (const [t, r] of ret) { const v = snaps[m].rows[t][f]; if (isNum(v)) { xs.push(v); ys.push(r); } }
      ic[f] = { ic: spearman(xs, ys), n: xs.length };
    }
    out.push({ decision: snaps[m].asOf, entry: e0.date, exit: e1.date, ic });
  }
  return out;
}

/** Rollierende Mittel je Faktor über die letzten 12/24/36 Monate (null, solange zu wenige Monate vorliegen). */
export function rolling(icMonths, top) {
  const res = {};
  for (const f of FACTORS) {
    const ics = icMonths.map((m) => m.ic[f].ic).filter(isNum);
    const ex = top.map((m) => (isNum(m.variants[f].net) ? m.variants[f].net - m.spy : null)).filter(isNum);
    res[f] = Object.fromEntries(WINDOWS.flatMap((w) => [['ic' + w, ics.length >= w ? mean(ics.slice(-w)) : null], ['q5MinusSpy' + w, ex.length >= w ? mean(ex.slice(-w)) : null]]));
    res[f].icAll = mean(ics); res[f].months = ics.length;
  }
  return res;
}

const p3 = (x) => (isNum(x) ? x.toFixed(3).replace('.', ',') : '–');
const pct = (x) => (isNum(x) ? (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace('.', ',') + ' %' : '–');
export function report(res) {
  const L = ['# Faktor-Monitor vorwärts (Forschung, nicht zertifiziert)', '',
    `Aus den unveränderlichen Faktor-Snapshots ab ${res.from}; ${res.months.length} abgeschlossene Monate (letzter Snapshot ${res.lastSnapshot}). Regel: docs/quant/MODELLPFLEGE.md.`, '',
    '| Monat | ' + FACTORS.join(' | ') + ' | SPY |', '|---|' + FACTORS.map(() => '---').join('|') + '|---|'];
  res.months.forEach((m, k) => L.push(`| ${m.decision} | ` + FACTORS.map((f) => `IC ${p3(m.ic[f].ic)} · ${pct(res.top[k]?.variants[f].net)}`).join(' | ') + ` | ${pct(res.top[k]?.spy)} |`));
  L.push('', '| Faktor | IC alle Monate | IC 12 M | IC 24 M | IC 36 M | oberes Fünftel − SPY 12 M |', '|---|---|---|---|---|---|');
  for (const f of FACTORS) { const r = res.rolling[f]; L.push(`| ${f} | ${p3(r.icAll)} (${r.months}) | ${p3(r.ic12)} | ${p3(r.ic24)} | ${p3(r.ic36)} | ${pct(r.q5MinusSpy12)} |`); }
  L.push('', 'Rollierende Werte erscheinen erst, wenn 12, 24 bzw. 36 abgeschlossene Monate vorliegen. Bis dahin gilt für die Halbjahresprüfung die Langzeitprüfung auf den PIT-Dokumenten.');
  return L.join('\n') + '\n';
}

function main() {
  const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
  const snaps = loadSnapshots('vu-factor-evidence-2.0.0', '0000-00'), spy = series('SPY'), cache = new Map();
  const priceOf = (t) => { if (!cache.has(t)) cache.set(t, series(t)); return cache.get(t); };
  const months = monthlyIc(snaps, priceOf, spy), top = evaluate(snaps, priceOf, spy, { variants: SINGLE });
  const res = { schema: 'faktor-monitor-vorwaerts-1.0.0', label: 'Forschung, nicht zertifiziert', from: snaps[0]?.asOf, lastSnapshot: snaps.at(-1)?.asOf, months, top, rolling: rolling(months, top) };
  if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, JSON.stringify(res, null, 1) + '\n'); }
  console.log(report(res));
}
if (import.meta.url === `file://${process.argv[1]}`) main();
