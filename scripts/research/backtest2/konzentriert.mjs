#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 14 – Konzentrierte Depots: dieselbe Großsuche wie Stufe 13, aber je Depotgröße getrennt geprüft.
 * Forschung, nicht zertifiziert. Protokoll: docs/research/backtest2/PROTOKOLL.md §4w (vor dem ersten Lauf festgelegt).
 *
 * Anlass (Owner 06.12.2026): Ein Depot mit wenigen Aktien ist recht, wenn die Rendite stimmt.
 * Frage: Lässt sich unter den konzentrierten Depots (5 oder 10 Titel) VORAB eine Regel wählen, die danach hält?
 *
 * Je Depotgröße (5, 10, 15, 25, 40 Titel; je 537.900 Depots):
 *   Verteilung im Nachhinein · Beständigkeit (die 200 Besten aus 2014–2019, danach) ·
 *   adaptiv A1 bis A5 wie Stufe 13, dazu A6 (Mischung der 5 besten aller Vorjahre), Auswahl nur innerhalb der Größe.
 * Urteil: bestanden nur bei Vorsprung zu SPY und p < 0,02 (0,10 geteilt durch fünf Größen); p < 0,10 heißt „auffällig“.
 *
 *   node scripts/research/backtest2/konzentriert.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import { monthEnds, loadInputs, parseArgs, FEATURES } from './merkmale.mjs';
import { crossSections } from './faktor-wf.mjs';
import { patternFlags } from './trader-wf.mjs';
import { valueAt } from './search.mjs';
import { R as BASE, DIMS, PER_SCORE, scoreSets, decode, labelOf, prepare, sweep, adaptiveRows, topK, ann, quantOf } from './grosssuche.mjs';

export const VERSION = 'backtest2-konzentriert-1.0.0';
export const R = Object.freeze({ ...BASE, persistenceN: 200, small: 5, pPass: 0.02, pNotable: 0.10 });
export const RULES = Object.freeze(['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
const NAMES = { A1: 'beste Rendite aller Vorjahre', A2: 'beste Rendite der letzten 3 Jahre', A3: 'beständigste', A4: 'Mischung der 100 besten aller Vorjahre', A5: 'Mischung der 100 besten der letzten 3 Jahre', A6: 'Mischung der 5 besten aller Vorjahre' };
const INNER = DIMS.exit.length * DIMS.universe.length * DIMS.regime.length;
/** Index der Depotgröße (Position in DIMS.slots) zu einer Depot-Nummer. */
export const slotIdxOf = (id) => Math.floor((id % PER_SCORE) / INNER) % DIMS.slots.length;

export function evaluate(D, sets, spyM, { rules = R, draws = 4999, log = () => {} } = {}) {
  const sw = sweep(D, sets, { log }), { yl, dd, nCfg, Y } = sw;
  const spyYearLog = new Float64Array(Y); spyM.forEach((r, e) => { spyYearLog[D.yIdx[e]] += Math.log(1 + r); });
  const nM = D.E, isFirst = D.years.map((y) => y < rules.splitYear), mFirst = D.months.filter((_, e) => isFirst[D.yIdx[e]]).length, mSecond = nM - mFirst;
  const full = new Float32Array(nCfg), first = new Float32Array(nCfg), second = new Float32Array(nCfg);
  for (let i = 0; i < nCfg; i++) { let a = 0, b = 0; for (let k = 0; k < Y; k++) { if (isFirst[k]) a += yl[i * Y + k]; else b += yl[i * Y + k]; } full[i] = Math.exp((a + b) / nM * 12) - 1; first[i] = Math.exp(a / mFirst * 12) - 1; second[i] = Math.exp(b / mSecond * 12) - 1; }
  const spy = { full: ann(spyM), first: ann(spyM.filter((_, e) => isFirst[D.yIdx[e]])), second: ann(spyM.filter((_, e) => !isFirst[D.yIdx[e]])) };
  const med = (a) => { const s = Float32Array.from(a).sort(); return s[Math.floor(s.length / 2)]; };
  const groups = DIMS.slots.map((slots, g) => {
    const mask = new Uint8Array(nCfg), ids = []; for (let i = 0; i < nCfg; i++) if (slotIdxOf(i) === g) { mask[i] = 1; ids.push(i); }
    const sorted = Float32Array.from(ids, (i) => full[i]).sort();
    const dist = { n: ids.length, median: quantOf(sorted, 0.5), p90: quantOf(sorted, 0.9), p99: quantOf(sorted, 0.99), max: sorted[sorted.length - 1], p10: quantOf(sorted, 0.1),
      aheadOfSpy: ids.filter((i) => full[i] > spy.full).length / ids.length, over20: ids.filter((i) => full[i] >= 0.2).length, over30: ids.filter((i) => full[i] >= 0.3).length, medianDrawdown: med(ids.map((i) => dd[i])) };
    const fm = Float32Array.from(first, (v, i) => (mask[i] ? v : NaN)), bestFirst = topK(fm, rules.persistenceN);
    const persistence = { n: bestFirst.length, firstMedian: med(bestFirst.map((i) => first[i])), secondMedian: med(bestFirst.map((i) => second[i])), secondAll: med(ids.map((i) => second[i])),
      aheadSecond: bestFirst.filter((i) => second[i] > spy.second).length / bestFirst.length, medianDrawdown: med(bestFirst.map((i) => dd[i])) };
    const best = topK(Float32Array.from(full, (v, i) => (mask[i] ? v : NaN)), 3).map((id) => ({ label: labelOf(decode(id, sets)), cagr: full[id], first: first[id], second: second[id], maxDrawdown: dd[id] }));
    const ar = adaptiveRows(sw, D, sets, spyM, spyYearLog, { rules, draws, mask, ruleList: RULES, names: NAMES, log });
    const adaptive = ar.rows.map((a) => ({ ...a, pass: a.excess > 0 && a.pBootstrap < rules.pPass, notable: a.excess > 0 && a.pBootstrap < rules.pNotable }));
    log(`Größe ${slots} fertig`);
    return { slots, dist, persistence, best, adaptive, spyTest: ann(ar.spyT), testWindow: [ar.monthsT[0], ar.monthsT.at(-1)] };
  });
  return { window: [D.months[0], D.months.at(-1)], months: nM, configs: nCfg, spy, groups, proven: groups.some((g) => g.adaptive.some((a) => a.pass)), notable: groups.some((g) => g.adaptive.some((a) => a.notable)) };
}

const pct = (x) => (x == null || !Number.isFinite(x) ? '–' : (x * 100).toFixed(1).replace('.', ',') + ' %');
const pp = (x) => (x == null || !Number.isFinite(x) ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace('.', ',') + ' Pp');
const p3 = (x) => (x == null ? '–' : x.toFixed(3).replace('.', ','));
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function report(res) {
  const e = res.result, T = ['# Konzentrierte Depots (Backtest 2.0, Stufe 14)' + (res.smoke ? ' – RAUCHTEST, kein Ergebnis' : ''), '',
    `**Forschung, nicht zertifiziert.** Nur für den Owner. ${e.window[0]} bis ${e.window[1]} (${e.months} Monate); Kosten abgezogen; delistete Titel enthalten. ${num(e.configs)} Depots, je Depotgröße getrennt. SPY ${pct(e.spy.full)} p. a. Datenstand-Fingerabdruck \`${res.dataFingerprint}\`.`, '',
    `**Urteil: ${e.proven ? 'mindestens eine vorab wählbare Regel besteht (Vorsprung zu SPY, p < 0,02)' : e.notable ? 'keine Regel besteht; mindestens eine ist auffällig (p < 0,10)' : 'keine vorab wählbare Regel besteht oder ist auffällig'}.**`, '',
    '## 1. Im Nachhinein je Depotgröße', '',
    '| Titel | Depots | schwächstes Zehntel bis | Median | bestes Hundertstel ab | Maximum | vor SPY | ≥ 20 % | ≥ 30 % | max. Verlust (Median) |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const g of e.groups) { const d = g.dist; T.push(`| ${g.slots} | ${num(d.n)} | ${pct(d.p10)} | ${pct(d.median)} | ${pct(d.p99)} | ${pct(d.max)} | ${pct(d.aheadOfSpy)} | ${num(d.over20)} | ${num(d.over30)} | ${pct(d.medianDrawdown)} |`); }
  T.push('', `## 2. Beständigkeit: die ${e.groups[0].persistence.n} Besten aus 2014–2019 je Größe, danach (SPY ab 2020 ${pct(e.spy.second)} p. a.)`, '',
    '| Titel | 2014–2019 (Median) | ab 2020 (Median) | alle Depots der Größe ab 2020 | davon vor SPY | max. Verlust (Median) |', '|---|---|---|---|---|---|');
  for (const g of e.groups) { const p = g.persistence; T.push(`| ${g.slots} | ${pct(p.firstMedian)} | **${pct(p.secondMedian)}** | ${pct(p.secondAll)} | ${pct(p.aheadSecond)} | ${pct(p.medianDrawdown)} |`); }
  T.push('', `## 3. Adaptiv je Größe: jedes Jahr neu gewählt, nur aus den Vorjahren (${e.groups[0].testWindow[0].slice(0, 7)} bis ${e.groups[0].testWindow[1].slice(0, 7)}, SPY ${pct(e.groups[0].spyTest)} p. a.)`, '',
    '| Titel | Regel | Rendite p. a. | vs. SPY | max. Verlust | Jahre vor SPY | p | Urteil |', '|---|---|---|---|---|---|---|---|');
  for (const g of e.groups) for (const a of g.adaptive) T.push(`| ${g.slots} | ${a.rule}: ${a.name} | ${pct(a.cagr)} | ${pp(a.excess)} | ${pct(a.maxDrawdown)} | ${a.yearsAhead}/${a.years} | ${p3(a.pBootstrap)} | ${a.pass ? 'bestanden' : a.notable ? 'auffällig' : 'nein'} |`);
  T.push('', '## 4. Die drei Besten im Nachhinein je Größe', '', '| Titel | Depot | Rendite p. a. | 2014–2019 | ab 2020 | max. Verlust |', '|---|---|---|---|---|---|');
  for (const g of e.groups) for (const b of g.best) T.push(`| ${g.slots} | ${b.label} | ${pct(b.cagr)} | ${pct(b.first)} | ${pct(b.second)} | ${pct(b.maxDrawdown)} |`);
  for (const g of e.groups.filter((x) => x.slots <= 10)) for (const a of g.adaptive.filter((x) => x.rule === 'A1' || x.rule === 'A6')) {
    T.push('', `### ${g.slots} Titel, ${a.rule}: gewählte Depots je Jahr`, '', '| Jahr | gewählt (nur aus Vorjahren) | Ergebnis im Jahr | SPY |', '|---|---|---|---|'); for (const c of a.chosen) T.push(`| ${c.year} | ${c.label} | ${pct(c.ret)} | ${pct(c.spy)} |`); }
  T.push('', '## Lesehilfe', '',
    '- Abschnitt 1 und 4 sind Rückblick: aus Hunderttausenden Depots sieht das beste immer überragend aus; das ist kein Beleg.',
    '- Abschnitt 2 und 3 sind die Probe mit dem Wissen von damals. Nur diese Zahlen lassen sich auf die Zukunft übertragen.',
    '- 30 Prüfungen (fünf Größen, sechs Regeln): bei p < 0,10 wären etwa drei allein durch Zufall auffällig. Deshalb gilt „bestanden“ erst bei p < 0,02.');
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
  fs.writeFileSync(path.join(a.out, 'konzentriert.json'), JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(a.out, 'KONZENTRIERT.md'), report(res));
  console.log(report(res));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
