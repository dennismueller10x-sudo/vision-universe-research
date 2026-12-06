#!/usr/bin/env node
/**
 * Backtest 2.0 – Monatslauf der zwei Vorwärtstest-Depots aus der Großsuche. Forschung, nicht zertifiziert; nur für den Owner.
 * Protokoll: docs/research/backtest2/PROTOKOLL.md §4x (registriert am 06.12.2026, zählt ab 12/2026).
 *
 * Anlass (Owner 06.12.2026): die auffällige Regel aus Stufe 14 und die Mischung aus Stufe 13 mit aktuellen Aktien mitlaufen lassen.
 *
 *   K5   „Konzentriert“: unter allen Depots mit 5 Titeln das mit der besten Rendite der letzten 3 Kalenderjahre (Stufe 14, A2).
 *   MIX  „Vision Universe Supertrader“: Mischung der 100 Depots mit der besten Rendite aller Vorjahre, alle Größen (Stufe 13, A4).
 *
 * Ablauf je Lauf: Großsuche bis zum letzten Monatsschluss rechnen · Jahresregel nur aus abgeschlossenen Vorjahren wählen ·
 * Bestand nach dem Handel am Stichtag ausgeben · Mitschrift der abgeschlossenen Monate ab Stichtag 30.11.2026.
 * Die Aktienliste steht nur im Artefakt (--out), nicht in der Konsole.
 *
 *   node scripts/research/backtest2/monatslauf.mjs --latest --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { monthEnds, loadInputs, parseArgs, FEATURES } from './merkmale.mjs';
import { crossSections } from './faktor-wf.mjs';
import { patternFlags } from './trader-wf.mjs';
import { valueAt } from './search.mjs';
import { R as BASE, DIMS, PER_SCORE, scoreSets, decode, labelOf, prepare, prepScore, runOne, sweep, adaptive } from './grosssuche.mjs';
import { slotIdxOf } from './konzentriert.mjs';

export const VERSION = 'backtest2-monatslauf-1.0.0';
export const R = Object.freeze({ ...BASE, registered: '2026-12-06', officialFrom: '2026-11-30', k5Slots: 5 });
export const DEPOTS = Object.freeze({ K5: { rule: 'A2', name: 'Konzentriert: bestes 5-Titel-Depot der letzten 3 Jahre' }, MIX: { rule: 'A4', name: 'Vision Universe Supertrader: Mischung der 100 besten Depots aller Vorjahre' } });

/** Bestand eines Depots nach dem Handel an den Stichtagen ab `from` (Gewichte am Depotwert). */
export function holdingsOf(D, c, lists, from) {
  const snap = { from, rows: [] }, out = new Float64Array(D.E);
  runOne(D, lists[c.pattern][c.universe], DIMS.slots[c.slots], c.exit, c.regime, out, R, snap);
  return { rows: snap.rows, log: out };
}

export function evaluate(D, sets, spyM, tickerOf, { rules = R, log = () => {} } = {}) {
  const sw = sweep(D, sets, { log }), { nCfg, Y } = sw, E = D.E, last = E - 1, yNow = D.yIdx[last];
  if (D.years[yNow] < rules.firstTestYear) throw new Error('MONATSLAUF_ZU_WENIG_HISTORIE');
  const spyYearLog = new Float64Array(Y); spyM.forEach((r, e) => { if (e < last) spyYearLog[D.yIdx[e]] += Math.log(1 + r); });
  const mask5 = new Uint8Array(nCfg); for (let i = 0; i < nCfg; i++) if (DIMS.slots[slotIdxOf(i)] === rules.k5Slots) mask5[i] = 1;
  const picks = { K5: adaptive(sw, D, spyYearLog, { rules, mask: mask5, ruleList: ['A2'] }).A2, MIX: adaptive(sw, D, spyYearLog, { rules, ruleList: ['A4'] }).A4 };
  const cfg = (id) => decode(id, sets), firstCounted = D.months.findIndex((d) => d >= rules.officialFrom);
  const depots = {};
  for (const k of Object.keys(DEPOTS)) {
    /* je Monat das Depot des Jahres; Bestände am letzten und vorletzten Stichtag; Monatsrenditen ab dem ersten gezählten Monat */
    const byYear = new Map(picks[k].map((p) => [p.y, p.ids])), need = new Map();
    for (const ids of byYear.values()) for (const id of ids) { const sc = Math.floor(id / PER_SCORE); if (!need.has(sc)) need.set(sc, []); need.get(sc).push(id); }
    const runs = new Map(); let done = 0;
    for (const [sc, ids] of need) { const lists = prepScore(D, sets[sc]); for (const id of new Set(ids)) runs.set(id, holdingsOf(D, cfg(id), lists, Math.max(0, last - 1))); if (++done % 100 === 0) log(`${k}: Nachrechnen ${done}/${need.size}`); }
    const weightsAt = (e) => { const ids = byYear.get(D.yIdx[e]) || [], w = new Map(); let cash = 0;
      for (const id of ids) { const row = runs.get(id).rows.find((r) => r.e === e); cash += row.cash / ids.length; for (const [s, x] of row.pos) w.set(s, (w.get(s) || 0) + x / ids.length); }
      return { cash, pos: [...w].map(([s, x]) => ({ ticker: tickerOf(s), weight: x })).sort((a, b) => b.weight - a.weight || (a.ticker < b.ticker ? -1 : 1)) }; };
    const now = weightsAt(last), before = last > 0 && byYear.has(D.yIdx[last - 1]) ? weightsAt(last - 1) : null;
    const prevSet = new Set(before ? before.pos.map((p) => p.ticker) : []), nowSet = new Set(now.pos.map((p) => p.ticker));
    const record = [];
    for (let e = Math.max(0, firstCounted); e >= 0 && e < last; e++) { const ids = byYear.get(D.yIdx[e]); if (!ids) continue; let v = 0; for (const id of ids) v += Math.exp(runs.get(id).log[e]) - 1; v /= ids.length;
      /* Wechselkosten zum Jahresbeginn wie in Stufe 13: Mischungen jedes Jahr, ein Einzeldepot nur bei Wechsel */
      const prevIds = e > 0 && D.yIdx[e - 1] !== D.yIdx[e] ? byYear.get(D.yIdx[e - 1]) : null; if (prevIds && (ids.length > 1 || prevIds[0] !== ids[0])) v = (1 + v) * (1 - rules.switchCost) - 1;
      record.push({ formation: D.months[e], net: v, spy: spyM[e] }); }
    const ids = byYear.get(yNow), list = now.pos.map((p) => p.ticker).sort().join(',');
    depots[k] = { name: DEPOTS[k].name, rule: DEPOTS[k].rule, year: D.years[yNow], depots: ids.length, label: ids.length > 1 ? `${ids.length} Depots, bestes davon: ${labelOf(cfg(ids[0]))}` : labelOf(cfg(ids[0])),
      titles: now.pos.length, cash: now.cash, holdings: now.pos, added: before ? now.pos.filter((p) => !prevSet.has(p.ticker)).map((p) => p.ticker) : null, removed: before ? before.pos.filter((p) => !nowSet.has(p.ticker)).map((p) => p.ticker) : null,
      listHash: crypto.createHash('sha256').update(D.months[last] + '|' + list).digest('hex'), record,
      total: record.length ? record.reduce((a, r) => a * (1 + r.net), 1) - 1 : null, spyTotal: record.length ? record.reduce((a, r) => a * (1 + r.spy), 1) - 1 : null };
  }
  return { asOf: D.months[last], months: E - 1, configs: nCfg, depots };
}

const pct = (x) => (x == null || !Number.isFinite(x) ? '–' : (x * 100).toFixed(1).replace('.', ',') + ' %');
export function report(res, { tickers = true } = {}) {
  const e = res.result, T = ['# Monatslauf Vorwärtstest-Depots K5 und MIX (Backtest 2.0)' + (res.smoke ? ' – RAUCHTEST, kein Ergebnis' : ''), '',
    `**Forschung, nicht zertifiziert. Keine Empfehlung.** Nur für den Owner. Stichtag ${e.asOf}; Regeln aus ${e.months} abgeschlossenen Monaten und ${String(e.configs).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} Depots. Zählt ab Stichtag ${R.officialFrom}. Datenstand-Fingerabdruck \`${res.dataFingerprint}\`.`, ''];
  for (const [k, d] of Object.entries(e.depots)) {
    T.push(`## ${k}: ${d.name}`, '', `Regel des Jahres ${d.year}: ${d.label}.`, '', `Bestand nach dem Handel am Stichtag: ${d.titles} Titel, Kasse ${pct(d.cash)}. Prüfsumme der Liste: \`${d.listHash}\`.`, '');
    if (tickers) {
      T.push('| Titel | Gewicht |', '|---|---|'); for (const h of d.holdings.slice(0, 40)) T.push(`| ${h.ticker} | ${pct(h.weight)} |`);
      if (d.holdings.length > 40) T.push(`| … weitere ${d.holdings.length - 40} | ${pct(d.holdings.slice(40).reduce((a, h) => a + h.weight, 0))} |`);
      if (d.added) T.push('', `Neu seit dem Vormonat: ${d.added.slice(0, 40).join(', ') || 'keine'}. Entfallen: ${d.removed.slice(0, 40).join(', ') || 'keine'}.`);
    } else T.push(`Die Aktienliste steht nur im Artefakt.${d.added ? ` Neu seit dem Vormonat: ${d.added.length}, entfallen: ${d.removed.length}.` : ''}`);
    T.push('', '| Stichtag (Monat danach) | Depot | SPY |', '|---|---|---|');
    if (!d.record.length) T.push('| noch kein abgeschlossener Monat | – | – |');
    for (const r of d.record) T.push(`| ${r.formation} | ${pct(r.net)} | ${pct(r.spy)} |`);
    if (d.record.length) T.push(`| **gesamt** | **${pct(d.total)}** | **${pct(d.spyTotal)}** |`);
    T.push('');
  }
  T.push('## Lesehilfe', '', '- Die Regel eines Jahres wird nur aus abgeschlossenen Vorjahren gewählt und gilt bis zum Jahresende.', '- Kauf und Verkauf zur Eröffnung des ersten Handelstags nach dem Stichtag, Kosten abgezogen. SPY als Kursrendite von Stichtag zu Stichtag.', '- Die Prüfsumme hält die Liste des Stichtags fest, ohne sie zu zeigen.');
  return T.join('\n') + '\n';
}

async function main() {
  const a = parseArgs(process.argv); a.latest = true;
  const { m, bench, diagnostics, bundleOf } = loadInputs(a);
  const xs = crossSections(m, bundleOf, { openLast: true }), flags = patternFlags(m, xs);
  const endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]), nextT = xs.map((x) => endsT[ends.indexOf(x.date) + 1] ?? x.t);
  const D = prepare(m, xs, flags, nextT), benchEnd = bench.SPY.at(-1)[0];
  /* SPY: Gesamtrendite, solange die Reihe reicht; danach Kursrendite aus dem Kalender */
  const spyM = D.X.map((x, e) => { const tn = nextT[xs.length - D.E + e], dn = m.dates[tn]; if (tn === x.t) return 0; return dn <= benchEnd ? valueAt(bench.SPY, dn) / valueAt(bench.SPY, x.date) - 1 : m.spyClose[tn] / m.spyClose[x.t] - 1; });
  const sets = a.smoke ? scoreSets(FEATURES.length, 1) : scoreSets();
  const result = evaluate(D, sets, spyM, (s) => m.ids[s].replace(/^ref_/, ''), { log: (s) => console.error(s) });
  const res = { schema: VERSION, label: 'Forschung, nicht zertifiziert', smoke: !!a.smoke, dataFingerprint: diagnostics.dataFingerprint, result };
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'monatslauf.json'), JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(a.out, 'MONATSLAUF.md'), report(res));
  console.log(report(res, { tickers: false }));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
