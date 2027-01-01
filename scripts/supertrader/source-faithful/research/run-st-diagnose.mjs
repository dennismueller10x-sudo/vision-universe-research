#!/usr/bin/env node
/**
 * Supertrader Diagnose (27.11.2026): Warum verlieren C01, C02, C03, C08 und C13 im historischen Test fast jedes Jahr?
 * Forschung, nicht zertifiziert. Ändert keine Methode, keine Engine und keine Referenz: alle Läufe gehen durch die
 * unveränderten Engines (methods/turtle.mjs, research/lifecycle-engine.mjs), nur mit anderen Einstellungen, die die
 * Engines schon kennen, oder mit einem Adapter-Wrapper, der Signale vorab auswählt.
 *
 * Je Methode ein kumulativer Wasserfall auf dem DEV-Snapshot (2016-01-04 bis 2026-09-30, DQ-K5 wie die Referenz):
 *   D0_REF         die Referenz wie im Top-5-Lauf (10 bp Slippage je Seite, 1 bp Gebühr, Intrabar PESSIMISTIC)
 *   D1_COST_LOW    günstiger Broker auf liquiden Werten: 3 bp Slippage, 1 bp Gebühr (1 € auf 10.000 €)
 *   D2_INTRABAR    + Kauf und Stopp auf derselben Tageskerze nicht mehr immer zum Schlechteren
 *                  (Turtle OPTIMISTIC_CERTAIN_RULE, übrige OPTIMISTIC); Obergrenze dessen, was Minutendaten zeigen könnten
 *   D3_SELECTION   + Turtle: Einheit mit 0,25 % statt 1 % Risiko (Aktien ohne Hebel, VU-Anpassung);
 *                    übrige: je Tag nur die 5 stärksten Signale (126-Tage-Rendite) statt Auswahl per Hash
 * TraderFox-Block (wie dort gerechnet, auf D3 aufbauend, kumulativ):
 *   T1_SURVIVORS   nur heute noch notierte Titel (keine Delistings, keine Datenlücken)
 *   T2_TOP1000_NOW + nur die 1.000 umsatzstärksten Titel am Ende des Fensters (Auswahl mit heutigem Wissen)
 *   T3_COST_ZERO   + keine Slippage, keine Gebühr (2 $ je Trade sind bei 10.000 $ unter 1 bp)
 *   T4_BEST_VARIANT+ die beste der registrierten Varianten der Methode, nachträglich nach CAGR gewählt
 *
 *   node scripts/supertrader/source-faithful/research/run-st-diagnose.mjs --snapshot sts1-<id> --out <dir außerhalb> \
 *     --reviewer-key <pem> [--methods TURTLE_S1,DARVAS,...] [--allow-code-version-change]
 *
 * Ausgabe nur nach --out: st-hist-top5.public.json (Zählungen, keine Renditezahl) und st-hist-top5.sealed.<owner|reviewer>.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as L from '../../validation/lib.mjs';
import { datasetFromPit } from '../runner/snapshot-input.mjs';
import { runTurtle, PARAMS as TURTLE_PARAMS } from '../methods/turtle.mjs';
import { fin, eligibleAtPriorSession, RESEARCH_UNIVERSE } from '../common/series.mjs';
import { attachSecPit } from './run-sf3-research.mjs';
import { SF5_LIFECYCLES } from './sf5-lifecycles.mjs';
import { runResearchLifecycle, prepareAll, PLATFORM_RESEARCH_PORTFOLIO_POLICY } from './lifecycle-engine.mjs';
import { summarizeRun, LABEL } from './run-st-hist-top5.mjs';
import * as S from './st9-v13-delisted-study.mjs';
import { buildSetupIndex, runMinerviniLifecycle, EQUITY_RESEARCH_PORTFOLIO_POLICY } from './minervini-execution.mjs';
import { REFERENCE_CONFIG as MIN_REFERENCE_CONFIG } from './minervini-lifecycle.mjs';
import { GROUP_VARIANTS, buildGroupStrength, groupEvidence, maRelation } from './industry-strength.mjs';
import { industryLeadership } from './context-evidence.mjs';
import { fundamentalEvidence } from './minervini-components.mjs';
import { fundamentalEvidenceSf6, splitAdjAt } from './minervini-fundamentals-sf6.mjs';
import { isoWeekKey } from '../../engine/indicators.mjs';
import { makeWeinsteinGroupMembership, cikCandidatesFromSegments } from '../adapters/industry-groups.mjs';
import { marketOn as kkMarketOn } from './kk-breakout-fidelity.mjs';
import { CORRELATION_VARIANTS, createCorrelationGroupProvider } from './turtle-correlation.mjs';
import { KK_PARAMS } from '../methods/kullamagi.mjs';
import { KK_MOMENTUM_INTERPRETATION } from '../product/detectors.mjs';
import { KK_EP_ADAPTER, EP_VARIANTS, KK_PL_ADAPTER, PL_VARIANTS, PS_VARIANTS, runParabolicShort, KK_EP_PS_VERSION } from './kk-ep-parabolic.mjs';
import { SWING_ADAPTERS, SWING_VARIANTS, SWING_RULES, SWING_OVERLAY, SWING_METHODS, SWING_VERSION, rsThresholds, rsPass, emaMarketDates, LEADER_MIX_ADAPTER, LEADER_MIX_CONFIG, marketStates, shiftedStates } from './swing-leaders.mjs';

import { LAB_VERSION, buildPlan, adapterMethod, minerviniMethod, turtleMethod, makeLevers, labMethod, labMetrics, checkChain, runLab, breadthAbove200, topGroups, dailyInterest } from './method-lab.mjs';
import { buildShortPlan, shortLevers, labShort, checkShort } from './short-lab.mjs';
import { loadEarningsDates, cikKey } from './earnings-dates.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
export const ST_DIAGNOSE_VERSION = 'st-diagnose-1.10.0'; // 1.10.0: Härtetest der Laborketten (labcheck); 1.9.0: Methoden-Labor (lab); 1.7.0: Reihenfolge-Probe (order); 1.6.0: Swing-Leader (O'Neil, Kell, Luk, Leader-Rücksetzer) und RS-/Marktfilter auf vorhandene Methoden (swing)
export const DIAG_METHODS = Object.freeze(['TURTLE_S1', 'TURTLE_S2', 'DARVAS', 'KK_BREAKOUT', 'HOLY_GRAIL_W_RAS97', 'BUYABLE_GAP_UP', 'WEINSTEIN_INVESTOR']);
export const COSTS = Object.freeze({ REF: Object.freeze({ slippageBps: 10, commissionBps: 1 }), LOW: Object.freeze({ slippageBps: 3, commissionBps: 1 }), ZERO: Object.freeze({ slippageBps: 0, commissionBps: 0 }) });
export const SELECTION = Object.freeze({ topK: 5, lookback: 126, rule: 'je Handelstag nur die topK Signale mit der höchsten Rendite über lookback Sitzungen bis zum Signalschluss (kausal)' });
export const TURTLE_STOCK_RISK = 0.0025;
export const TOP_NOW = Object.freeze({ count: 1000, sessions: 60 });
export const MAX_VARIANTS = 8;
export const STEPS = Object.freeze(['D0_REF', 'D1_COST_LOW', 'D2_INTRABAR', 'D3_SELECTION', 'T1_SURVIVORS', 'T2_TOP1000_NOW', 'T3_COST_ZERO', 'T4_BEST_VARIANT']);
const sha = (x) => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
const argOf = (argv) => (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

/** Nur heute noch notierte Titel: Segmente ohne Endereignis im Fenster (kein Delisting, keine Datenlücke). */
export function survivorsOnly(ds) {
  return { ...ds, securities: ds.securities.filter((s) => !s.terminal) };
}
/** Die count umsatzstärksten Titel am Fensterende (Mittel aus Rohkurs x Rohvolumen der letzten sessions Sitzungen bis to). */
export function topByDollarVolumeAtEnd(ds, { to, count = TOP_NOW.count, sessions = TOP_NOW.sessions } = {}) {
  const rows = [];
  for (const s of ds.securities) {
    let j = s.bars.length - 1; while (j >= 0 && to && s.bars[j].date > to) j--;
    let sum = 0, n = 0;
    for (let k = j; k >= 0 && k > j - sessions; k--) { const b = s.bars[k], v = (b.rawClose ?? b.close) * (b.rawVolume ?? b.volume); if (Number.isFinite(v)) { sum += v; n++; } }
    if (n) rows.push([s.id, sum / n]);
  }
  const keep = new Set(rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, count).map((r) => r[0]));
  return { ...ds, securities: ds.securities.filter((s) => keep.has(s.id)) };
}
/** Umschlag p. a.: Kaufvolumen / mittleres Kapital / Jahre; Kostenanteil p. a. = gezahlte Kosten / mittleres Kapital / Jahre. */
export function turnover(run) {
  const curve = run.curve || [];
  if (curve.length < 2) return { turnoverPerYear: null, costsPerYearOfEquity: null };
  const avg = curve.reduce((a, p) => a + p.equity, 0) / curve.length, years = (Date.parse(curve.at(-1).date) - Date.parse(curve[0].date)) / (365.25 * 864e5);
  const buys = (run.ledger || []).filter((r) => r.side === 'BUY').reduce((a, r) => a + (r.gross || 0), 0);
  return { turnoverPerYear: avg > 0 && years > 0 ? buys / avg / years : null, costsPerYearOfEquity: avg > 0 && years > 0 ? (run.counts?.costs ?? 0) / avg / years : null };
}
/**
 * Auswahl nach Stärke ohne Eingriff in die Engine: ein Wrapper um den Adapter, der an jedem Tag nur die topK Signale
 * mit der höchsten Rendite über lookback Sitzungen weitergibt. Grundlage sind dieselben Setups und dieselbe
 * Zulässigkeit (Stopp, Order) wie in der Referenz; der Forschungsuniversums-Filter wird wie in der Engine angewandt.
 */
export function rankedAdapter(inner, ds, cfg, prepared, { topK = SELECTION.topK, lookback = SELECTION.lookback, universe = RESEARCH_UNIVERSE } = {}) {
  const idOf = new Map(), byDate = new Map();
  for (const s of ds.securities) {
    const ctx = prepared.get(s.id); if (!ctx) continue;
    idOf.set(ctx, s);
    for (let i = 0; i < s.bars.length; i++) {
      const setup = inner.signalAt(ctx, i, cfg); if (!setup) continue;
      const el = inner.eligibility({ ctx, setup, bars: s.bars, i, cfg });
      if (!el.order || (el.blockers && el.blockers.length)) continue;
      if (!eligibleAtPriorSession(s.bars, el.order.type === 'ON_CLOSE' || inner.closeEntry?.(cfg) ? i : i + 1, universe)) continue;
      const c = s.bars[i].close, c0 = i - lookback >= 0 ? s.bars[i - lookback].close : null;
      const strength = fin(c) && fin(c0) && c0 > 0 ? c / c0 - 1 : -Infinity;
      const d = s.bars[i].date; (byDate.get(d) || byDate.set(d, []).get(d)).push([s.id, strength]);
    }
  }
  const sel = new Map();
  for (const [d, rows] of byDate) sel.set(d, new Set(rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, topK).map((r) => r[0])));
  return {
    ...inner, version: `${inner.version}+ranked-${topK}-${lookback}`,
    signalAt(ctx, i, c) {
      const st = inner.signalAt(ctx, i, c); if (!st) return null;
      const sec = idOf.get(ctx), d = sec?.bars[i]?.date;
      return sec && sel.get(d)?.has(sec.id) ? st : null;
    },
  };
}

const variantConfig = (lc, v) => v.config ?? { ...lc.variants.find((x) => x.id === 'REF').config, ...v.changes };
const pick = (x, run) => ({ trades: x.trades, closedTrades: x.closedTrades, hitRate: x.hitRate, totalReturn: x.totalReturn, cagr: x.cagr, maxDrawdown: x.maxDrawdown, sharpe: x.sharpe, spyCagr: x.spyCagr, spyDistance: x.spyDistance, costsPaid: x.costsPaid, exposure: x.exposure, medianHoldingSessions: x.medianHoldingSessions, annualReturns: x.annualReturns, ...turnover(run), reconciliation: run.reconciliation?.pass ?? null });

function turtleRun(ds, system, window, { costs, entryBarOrder = 'PESSIMISTIC', P = TURTLE_PARAMS, openBreakout = 'SKIP', failsafeExit = '10D' }) {
  const r = runTurtle(ds, { system, from: window.from, to: window.to, scenario: 'S0_LAST_PRICE', slippageBps: costs.slippageBps, commissionBps: costs.commissionBps, entryBarOrder, P, openBreakout, failsafeExit });
  const x = summarizeRun({ run: r, trades: r.positionTrades.map((t) => ({ status: 'CLOSED', pnl: t.pnl })), metricTrades: r.positionTrades }, ds);
  return pick(x, r);
}
function lifecycleRun(ds, lc, window, { costs, config, prepared, ranked }) {
  const adapter = ranked ? rankedAdapter(lc.adapter, ds, config, prepared) : lc.adapter;
  const r = runResearchLifecycle(ds, { adapter, config, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...costs }, prepared, from: window.from, to: window.to });
  const x = summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds);
  return pick(x, r);
}
const subset = (prepared, ds) => new Map(ds.securities.filter((s) => prepared.has(s.id)).map((s) => [s.id, prepared.get(s.id)]));

/** Wasserfall einer Methode. Jeder Schritt ist ein eigener Lauf ab Startkapital. */
export function diagnoseMethod(ds, key, { window = L.WINDOW, log = () => {} } = {}) {
  const steps = {}, note = (id, v) => { steps[id] = v; log(`${key} ${id}: ${v.trades ?? v.best?.trades ?? 0} trades`); };
  const surv = survivorsOnly(ds), top = topByDollarVolumeAtEnd(surv, { to: window.to });
  const population = { all: ds.securities.length, survivors: surv.securities.length, top1000Now: top.securities.length };
  if (key === 'TURTLE_S1' || key === 'TURTLE_S2') {
    const system = key === 'TURTLE_S1' ? 'S1' : 'S2', P3 = { ...TURTLE_PARAMS, unitRiskFraction: TURTLE_STOCK_RISK }, opt = 'OPTIMISTIC_CERTAIN_RULE';
    note('D0_REF', turtleRun(ds, system, window, { costs: COSTS.REF }));
    note('D1_COST_LOW', turtleRun(ds, system, window, { costs: COSTS.LOW }));
    note('D2_INTRABAR', turtleRun(ds, system, window, { costs: COSTS.LOW, entryBarOrder: opt }));
    note('D3_SELECTION', turtleRun(ds, system, window, { costs: COSTS.LOW, entryBarOrder: opt, P: P3 }));
    note('T1_SURVIVORS', turtleRun(surv, system, window, { costs: COSTS.LOW, entryBarOrder: opt, P: P3 }));
    note('T2_TOP1000_NOW', turtleRun(top, system, window, { costs: COSTS.LOW, entryBarOrder: opt, P: P3 }));
    note('T3_COST_ZERO', turtleRun(top, system, window, { costs: COSTS.ZERO, entryBarOrder: opt, P: P3 }));
    const variants = [
      ['UNIT_RISK_0005', { P: { ...TURTLE_PARAMS, unitRiskFraction: 0.005 } }], ['UNIT_RISK_001', { P: TURTLE_PARAMS }], ['ENTRY_BAR_OPTIMISTIC', { entryBarOrder: 'OPTIMISTIC' }],
      ...(system === 'S1' ? [['OPEN_BREAKOUT_TAKE', { openBreakout: 'TAKE' }], ['FAILSAFE_EXIT_20D', { failsafeExit: '20D' }]] : []),
    ];
    const all = variants.map(([id, o]) => [id, turtleRun(top, system, window, { costs: COSTS.ZERO, entryBarOrder: opt, P: P3, ...o })]);
    note('T4_BEST_VARIANT', bestOf(all, steps.T3_COST_ZERO));
    return { key, kind: 'TURTLE', population, steps, settings: { turtleStockRisk: TURTLE_STOCK_RISK, entryBarOrderD2: opt } };
  }
  const lc = SF5_LIFECYCLES.find((x) => x.key === key);
  if (!lc) throw new Error(`UNKNOWN_METHOD ${key}`);
  const ref = variantConfig(lc, { id: 'REF', changes: {} }), opt = { ...ref, intrabarOrder: 'OPTIMISTIC' };
  const prepRef = prepareAll(ds, lc.adapter, ref), prepOpt = prepareAll(ds, lc.adapter, opt);
  note('D0_REF', lifecycleRun(ds, lc, window, { costs: COSTS.REF, config: ref, prepared: prepRef }));
  note('D1_COST_LOW', lifecycleRun(ds, lc, window, { costs: COSTS.LOW, config: ref, prepared: prepRef }));
  note('D2_INTRABAR', lifecycleRun(ds, lc, window, { costs: COSTS.LOW, config: opt, prepared: prepOpt }));
  note('D3_SELECTION', lifecycleRun(ds, lc, window, { costs: COSTS.LOW, config: opt, prepared: prepOpt, ranked: true }));
  note('T1_SURVIVORS', lifecycleRun(surv, lc, window, { costs: COSTS.LOW, config: opt, prepared: subset(prepOpt, surv), ranked: true }));
  note('T2_TOP1000_NOW', lifecycleRun(top, lc, window, { costs: COSTS.LOW, config: opt, prepared: subset(prepOpt, top), ranked: true }));
  note('T3_COST_ZERO', lifecycleRun(top, lc, window, { costs: COSTS.ZERO, config: opt, prepared: subset(prepOpt, top), ranked: true }));
  const all = [];
  for (const v of lc.variants.filter((x) => x.id !== 'REF').slice(0, MAX_VARIANTS)) {
    const cfg = { ...variantConfig(lc, v), intrabarOrder: 'OPTIMISTIC' };
    try { all.push([v.id, lifecycleRun(top, lc, window, { costs: COSTS.ZERO, config: cfg, prepared: prepareAll(top, lc.adapter, cfg), ranked: true })]); }
    catch (e) { all.push([v.id, { skipped: String(e.message || e).slice(0, 120) }]); }
  }
  note('T4_BEST_VARIANT', bestOf(all, steps.T3_COST_ZERO));
  return { key, kind: 'LIFECYCLE', candidateId: lc.candidateId, population, steps, settings: { selection: SELECTION } };
}
/** Beste Variante nach CAGR, nachträglich gewählt (genau das, was ein Nutzer mit vielen Versuchen tut). */
export function bestOf(all, base) {
  const ok = all.filter(([, r]) => Number.isFinite(r.cagr));
  const best = ok.reduce((a, b) => (b[1].cagr > a[1].cagr ? b : a), ['T3_COST_ZERO', base]);
  return { ...best[1], chosenVariant: best[0], tried: all.length + 1, variants: Object.fromEntries(all.map(([id, r]) => [id, r.skipped ? r : { cagr: r.cagr, maxDrawdown: r.maxDrawdown, trades: r.trades }])) };
}

/**
 * TraderFox-Vergleich (28.11.2026): dieselben Regeln einmal auf alle damals handelbaren Titel (mit Delistings) und einmal nur
 * auf die 1.000 heute umsatzstärksten, heute noch notierten Titel. Sonst identisch: günstige Kosten (LOW), Tageskerze
 * optimistisch, Turtle-Einheit 0,25 % Risiko, KEINE Auswahl nach Stärke (die Methode bleibt unverändert).
 */
export const TOP1000_METHODS = Object.freeze(['TURTLE_S1', 'TURTLE_S2', 'DARVAS', 'WEINSTEIN_INVESTOR', 'WEINSTEIN_TRADER', 'MINERVINI_SEPA', 'MINERVINI_POWER_PLAY', 'KK_BREAKOUT', 'POCKET_PIVOT', 'BUYABLE_GAP_UP', 'HOLY_GRAIL_W_RAS97']);
export function compareTop1000(ds, key, { window = L.WINDOW, log = () => {} } = {}) {
  const top = topByDollarVolumeAtEnd(survivorsOnly(ds), { to: window.to });
  const run = (d) => {
    if (key === 'TURTLE_S1' || key === 'TURTLE_S2') return turtleRun(d, key === 'TURTLE_S1' ? 'S1' : 'S2', window, { costs: COSTS.LOW, entryBarOrder: 'OPTIMISTIC_CERTAIN_RULE', P: { ...TURTLE_PARAMS, unitRiskFraction: TURTLE_STOCK_RISK } });
    if (key === 'MINERVINI_SEPA' || key === 'MINERVINI_POWER_PLAY') {
      const strategy = key === 'MINERVINI_SEPA' ? 'SEPA' : 'POWER_PLAY', config = { ...MIN_REFERENCE_CONFIG, intrabarOrder: 'OPTIMISTIC' };
      const r = runMinerviniLifecycle(d, { strategy, setupIndex: buildSetupIndex(d, strategy, { from: window.from }), config, policy: { ...EQUITY_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW }, from: window.from, to: window.to });
      return pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, d), r);
    }
    const lc = SF5_LIFECYCLES.find((x) => x.key === key);
    if (!lc) throw new Error(`UNKNOWN_METHOD ${key}`);
    const cfg = { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' };
    return lifecycleRun(d, lc, window, { costs: COSTS.LOW, config: cfg, prepared: prepareAll(d, lc.adapter, cfg) });
  };
  const honest = run(ds); log(`${key} ALL: ${honest.trades} trades`);
  const top1000 = run(top); log(`${key} TOP1000: ${top1000.trades} trades`);
  return { key, population: { all: ds.securities.length, top1000Now: top.securities.length }, honest, top1000 };
}

/**
 * Techno-fundamentale Auswahl (Owner 29.11.2026: die manuellen Auswahlregeln der Quellen automatisieren). VU-Lesart je
 * Methode, nur Regeln, die die Quelle selbst verlangt; Branche = PIT-SIC-Gruppe (SIC3, Annäherung), Gewinn = SEC-PIT:
 *  - LEADER   „stärkste Aktie der Branche“: Rang in der eigenen SIC-Gruppe nach 52-Wochen-Veränderung im obersten Fünftel;
 *  - GROUP    „wachsende Branche“ / „keine negative Gruppe“: Gruppenindex über steigender 30-Wochen-Linie;
 *  - EARNINGS „steigende Gewinnkraft“ / „starke Fundamentaldaten“: EPS und Umsatz im letzten gemeldeten Quartal über Vorjahr.
 * Fehlt eine Angabe (keine Gruppe, keine SEC-Daten), ist die Regel nicht erfüllt (fail closed, wie die Quelle verlangt).
 */
export const TECHNO_RULES = Object.freeze({
  DARVAS: Object.freeze({ rules: ['LEADER', 'GROUP', 'EARNINGS'], source: 'DAR-SF-SELECTION (DAR-Q12, DAR-B9..B11): stärkste Aktie einer wachsenden Branche mit steigender Gewinnkraft' }),
  WEINSTEIN_INVESTOR: Object.freeze({ rules: ['GROUP'], unknownGroupPasses: true, source: 'WEIN-SF-GROUP: kein Kauf in einer negativen Gruppe (unbekannt ist nicht negativ, wie der Tageslauf)' }),
  WEINSTEIN_TRADER: Object.freeze({ rules: ['GROUP'], unknownGroupPasses: true, source: 'WEIN-SF-GROUP: kein Kauf in einer negativen Gruppe (unbekannt ist nicht negativ, wie der Tageslauf)' }),
  POCKET_PIVOT: Object.freeze({ rules: ['LEADER', 'EARNINGS'], source: 'MOKA-MR-THEME / MOKA-SF-PP-CONTEXT: Führung, starke Fundamentaldaten' }),
  BUYABLE_GAP_UP: Object.freeze({ rules: ['LEADER', 'EARNINGS'], source: 'MOKA-MR-LEAD / MOKA-SF-BGU-CONTEXT: Führung oder Thema' }),
  KK_BREAKOUT: Object.freeze({ rules: ['LEADER'], source: 'KK-SF-PRIORITY: die stärksten Titel zuerst' }),
  MINERVINI_SEPA: Object.freeze({ rules: ['EARNINGS'], engine: 'MINERVINI', source: 'MIN-SF-FUNDAMENTALS (MIN-EPS-01, MIN-QUALITY-03): Gewinn- und Umsatzwachstum; ohne Schwelle (MIN-EPS-02). Power Play braucht keine sichtbaren Fundamentaldaten (MIN-SF-PP-NOFUND) und bleibt ohne Regel' }),
});
export const TECHNO_CONVENTIONS = Object.freeze({ leaderPercentile: 0.8, groupLabel: 'ABOVE_RISING_MA30W', epsYoyAbove: 0, revenueYoyAbove: 0, groupVariant: 'SIC3-EW-MIN5-400D-WIDE' });

/**
 * industryLeadership (context-evidence.mjs) mit Zwischenspeicher je Woche (Gruppe je Titel) und je Gruppe und Sitzung
 * (Rangliste). Gleiche Rechnung wie das Original (252 Sitzungen bis zum Vortag, beide Enden belegt), nur einmal statt je
 * Signal; Test DIAG-7 prüft die Gleichheit.
 */
export function cachedLeadership(built) {
  if (!built || built.status !== 'BUILT') return (id, date) => industryLeadership(built, id, date);
  const lookback = 252, idxOf = new Map(built.calendar.map((d, k) => [d, k])), groupMaps = new Map(), ranks = new Map();
  const groupMapFor = (week) => {
    let m = groupMaps.get(week); if (m) return m;
    m = new Map(); const r = built.rosterByWeek.get(week);
    if (r) for (const g of r.groups.keys()) for (const id of built.rosterIds(g, week) || []) if (!m.has(id)) m.set(id, g);
    groupMaps.set(week, m); return m;
  };
  return (id, date) => {
    const t = built.calendar.findLastIndex((d) => d < date);
    if (t < 0) return { status: 'INSUFFICIENT_HISTORY' };
    const di = idxOf.get(date), week = built.weekOf[di !== undefined ? di : t];
    const group = groupMapFor(week).get(id);
    if (!group) return { status: 'UNKNOWN_MEMBERSHIP' };
    const key = group + '|' + week + '|' + t;
    let rows = ranks.get(key);
    if (!rows) {
      const a = t - lookback;
      rows = (built.rosterIds(group, week) || []).map((x) => { const c = built.closes.get(x); return [x, c && a >= 0 && c[a] === c[a] && c[t] === c[t] && c[a] > 0 ? c[t] / c[a] - 1 : null]; }).filter(([, v]) => fin(v)).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
      ranks.set(key, rows);
    }
    const k = rows.findIndex(([x]) => x === id);
    if (k < 0) return { status: 'INSUFFICIENT_HISTORY', group };
    return { status: 'EVIDENCE_ONLY', group, membersRanked: rows.length, rank: k + 1, percentileInGroup: rows.length > 1 ? 1 - k / (rows.length - 1) : 1 };
  };
}
const LEAD_CACHE = new WeakMap();
const leadFn = (built) => { if (!built || typeof built !== 'object') return (id, date) => industryLeadership(built, id, date); let f = LEAD_CACHE.get(built); if (!f) { f = cachedLeadership(built); LEAD_CACHE.set(built, f); } return f; };

const GROUP_CACHE = new WeakMap();
/**
 * Nur der Trend aus groupEvidence (gleiche Woche: die letzte Kalenderwoche vor der Entscheidungswoche; gleiche
 * maRelation), ohne Gruppenbreite und -volumen, die hier nicht gebraucht werden; je Gruppe und Woche einmal.
 */
export function groupTrendCached(built, group, week) {
  if (!built || typeof built !== 'object' || !built.groups) return groupEvidence(built, group, week);
  let m = GROUP_CACHE.get(built); if (!m) { m = new Map(); GROUP_CACHE.set(built, m); built._weekKeys ??= [...new Set(built.weekOf)].sort(); }
  const k = group + '|' + week; let v = m.get(k);
  if (!v) {
    const g = built.groups.get(group);
    let lo = 0, hi = built._weekKeys.length - 1, prior = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (built._weekKeys[mid] < week) { prior = built._weekKeys[mid]; lo = mid + 1; } else hi = mid - 1; }
    const w = g && prior !== null ? g.weeks.findIndex((x) => x.key === prior) : -1;
    v = !g ? { status: 'UNKNOWN_MEMBERSHIP' } : w < 0 || !fin(g.weeks[w].close) ? { status: 'INSUFFICIENT_HISTORY' } : { status: 'KNOWN', maRelation: maRelation(g.weeks, w) };
    m.set(k, v);
  }
  return v;
}
/** Prüft die techno-fundamentalen Regeln für einen Titel an einem Signaltag (nur Wissen bis zum Vortag bzw. Meldedatum). */
export function technoCheck(sec, date, built, rules, { unknownGroupPasses = false } = {}) {
  const out = { pass: true, failed: [] };
  const lead = rules.includes('LEADER') || rules.includes('GROUP') ? leadFn(built)(sec.id, date) : null;
  if (rules.includes('LEADER') && !(lead?.status === 'EVIDENCE_ONLY' && lead.percentileInGroup >= TECHNO_CONVENTIONS.leaderPercentile)) out.failed.push(lead?.status === 'EVIDENCE_ONLY' ? 'LEADER_NOT_TOP_QUINTILE' : `LEADER_${lead?.status ?? 'NONE'}`);
  if (rules.includes('GROUP')) {
    const g = lead?.group ? groupTrendCached(built, lead.group, isoWeekKey(date)) : null;
    const known = !!g?.maRelation?.label && g.maRelation.label !== 'INSUFFICIENT_HISTORY' && g.maRelation.status !== 'INSUFFICIENT_HISTORY';
    if (unknownGroupPasses && !known) { /* unbekannte Gruppe ist nicht negativ */ }
    else if (!(g?.maRelation?.label === TECHNO_CONVENTIONS.groupLabel)) out.failed.push(g?.maRelation?.label ? `GROUP_${g.maRelation.label}` : `GROUP_${lead?.status ?? 'NONE'}`);
  }
  if (rules.includes('EARNINGS')) {
    const f = fundamentalEvidence(sec.fund, date);
    const ok = f.status === 'EVIDENCE_ONLY' && fin(f.eps?.latestYoy) && f.eps.latestYoy > TECHNO_CONVENTIONS.epsYoyAbove && fin(f.revenue?.latestYoy) && f.revenue.latestYoy > TECHNO_CONVENTIONS.revenueYoyAbove;
    if (!ok) out.failed.push(f.status === 'EVIDENCE_ONLY' ? 'EARNINGS_NOT_GROWING' : `EARNINGS_${f.status}`);
  }
  out.pass = out.failed.length === 0;
  return out;
}
/** Wrapper um einen Lifecycle-Adapter: gibt nur Signale weiter, die die techno-fundamentalen Regeln der Methode erfüllen. */
export function technoAdapter(inner, ds, cfg, prepared, { built, rules, counts = {}, unknownGroupPasses = false }) {
  const secOf = new Map();
  for (const s of ds.securities) { const c = prepared.get(s.id); if (c) secOf.set(c, s); }
  return {
    ...inner, version: `${inner.version}+techno-${rules.join('-')}`,
    signalAt(ctx, i, c) {
      const st = inner.signalAt(ctx, i, c); if (!st) return null;
      const sec = secOf.get(ctx); if (!sec) return null;
      const d = sec.bars[i].date, key = sec.id + '|' + d;
      // die Engine fragt je Titel und Tag einmal; kein Speicher je Signal (Darvas: Millionen stehender Boxen)
      const c0 = technoCheck(sec, d, built, rules, { unknownGroupPasses }), r = c0.pass;
      counts.checked = (counts.checked || 0) + 1; if (r) counts.passed = (counts.passed || 0) + 1; for (const f of c0.failed) counts[f] = (counts[f] || 0) + 1;
      return r ? st : null;
    },
  };
}
/** Vorher/Nachher: dieselbe Methode ohne und mit techno-fundamentaler Auswahl, je auf allen Titeln und auf den heute 1.000 größten. */
export function compareTechno(ds, key, { built, window = L.WINDOW, log = () => {} } = {}) {
  if (TECHNO_RULES[key]?.engine === 'MINERVINI') return compareMinerviniTechno(ds, key, { window, log });
  const spec = TECHNO_RULES[key], lc = SF5_LIFECYCLES.find((x) => x.key === key);
  if (!spec || !lc) throw new Error(`NO_TECHNO_RULES ${key}`);
  const cfg = { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' };
  const top = topByDollarVolumeAtEnd(survivorsOnly(ds), { to: window.to });
  const run = (d, techno) => {
    const prepared = prepareAll(d, lc.adapter, cfg), counts = {};
    const adapter = techno ? technoAdapter(lc.adapter, d, cfg, prepared, { built, rules: spec.rules, counts, unknownGroupPasses: !!spec.unknownGroupPasses }) : lc.adapter;
    const r = runResearchLifecycle(d, { adapter, config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW }, prepared, from: window.from, to: window.to });
    return { ...pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, d), r), ...(techno ? { filter: counts } : {}) };
  };
  const out = { key, rules: spec.rules, source: spec.source, conventions: TECHNO_CONVENTIONS, before: run(ds, false), after: run(ds, true), beforeTop1000: run(top, false), afterTop1000: run(top, true) };
  log(`${key} TECHNO: ${out.before.trades} -> ${out.after.trades} trades`);
  return out;
}
/**
 * Minervini SEPA (06.12.2026): Gewinnbedingung MIN-SF-FUNDAMENTALS als Filter auf den Setup-Index (die Lifecycle-Engine
 * bleibt unverändert). Zwei Lesarten der Quartalsreihe:
 *  - RAW    fundamentalEvidence wie bei Darvas/BGU (erstgemeldeter Wert; über einen Split hinweg verzerrt);
 *  - SPLIT  fundamentalEvidenceSf6: Vorjahres-EPS split-konsistent; nicht bestimmbar = nicht erfüllt. Das entspricht den
 *           Daten des Tageslaufs (quant/data/sec/consumer trägt die zuletzt gemeldeten, split-bereinigten Vergleichswerte).
 *  - SPLIT_Q4 (nachgetragen vor dem zweiten Lauf, Lauf 47664000084 zeigte 32 % nicht bestimmbare Prüfungen): wie SPLIT, aber
 *           ein abgeleitetes Q4 (FY - Q1..Q3) gilt als einheitlich, wenn in den 760 Tagen bis zur aktuellen Meldung kein
 *           Split liegt (splitAdj unverändert; deckt alle Meldungen beider Geschäftsjahre); dann ist der erstgemeldete
 *           Vorjahresvergleich unverzerrt. Mit Split bleibt es nicht bestimmbar.
 * Erfüllt: EPS und Umsatz des letzten vor dem Setup-Tag gemeldeten Quartals über dem Vorjahresquartal (TECHNO_CONVENTIONS).
 */
export const MINERVINI_EARNINGS_READINGS = Object.freeze(['RAW', 'SPLIT', 'SPLIT_Q4']);
const noSplitBetween = (bars, a, b) => { const x = splitAdjAt(bars, a), y = splitAdjAt(bars, b); return fin(x) && fin(y) && Math.abs(x / y - 1) < 1e-9; };
const minusDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
export function minerviniEarningsCheck(sec, date, reading = 'SPLIT', limits = null) {
  const C = limits ?? TECHNO_CONVENTIONS;
  if (reading === 'RAW') return technoCheck(sec, date, null, ['EARNINGS']);
  const f = fundamentalEvidenceSf6(sec.fund, date, sec.bars);
  if (f.status !== 'EVIDENCE_ONLY') return { pass: false, failed: [`EARNINGS_${f.status}`] };
  let eps = f.epsSplitConsistent?.latestYoy;
  const q0 = f.epsSplitConsistent?.quarters?.[0], v0 = f.eps?.quarters?.[0];
  if (reading === 'SPLIT_Q4' && !fin(eps) && q0?.status === 'UNDETERMINABLE_DERIVED_Q4' && v0 && fin(v0.yoy)) {
    if (q0.filed && noSplitBetween(sec.bars, minusDays(q0.filed, 760), q0.filed)) eps = v0.yoy;
  }
  const rev = f.revenue?.latestYoy;
  if (!fin(eps)) return { pass: false, failed: ['EARNINGS_EPS_UNDETERMINABLE'] };
  const ok = eps > C.epsYoyAbove && fin(rev) && rev > C.revenueYoyAbove;
  return { pass: ok, failed: ok ? [] : ['EARNINGS_NOT_GROWING'] };
}
/** Setup-Index ohne die Setups, deren Titel am Setup-Tag die Gewinnbedingung nicht erfüllt; zählt die Gründe. */
export function filterSetupIndex(setupIndex, ds, reading, counts = {}) {
  const byId = new Map(ds.securities.map((s) => [s.id, s])), index = new Map();
  for (const [id, setups] of setupIndex.index) {
    const s = byId.get(id), kept = new Map();
    for (const [i, rec] of setups) {
      counts.checked = (counts.checked || 0) + 1;
      const r = minerviniEarningsCheck(s, rec.date ?? s.bars[i]?.date, reading);
      if (r.pass) { kept.set(i, rec); counts.passed = (counts.passed || 0) + 1; } else for (const f of r.failed) counts[f] = (counts[f] || 0) + 1;
    }
    if (kept.size) index.set(id, kept);
  }
  return { ...setupIndex, index };
}
export function compareMinerviniTechno(ds, key, { window = L.WINDOW, log = () => {} } = {}) {
  const spec = TECHNO_RULES[key];
  if (spec?.engine !== 'MINERVINI') throw new Error(`NO_MINERVINI_TECHNO ${key}`);
  const strategy = key === 'MINERVINI_SEPA' ? 'SEPA' : 'POWER_PLAY', config = { ...MIN_REFERENCE_CONFIG, intrabarOrder: 'OPTIMISTIC' };
  const top = topByDollarVolumeAtEnd(survivorsOnly(ds), { to: window.to });
  const run = (d, reading) => {
    const base = buildSetupIndex(d, strategy, { from: window.from }), counts = {};
    const setupIndex = reading ? filterSetupIndex(base, d, reading, counts) : base;
    const r = runMinerviniLifecycle(d, { strategy, setupIndex, config, policy: { ...EQUITY_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW }, from: window.from, to: window.to });
    return { ...pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, d), r), ...(reading ? { reading, filter: counts } : {}) };
  };
  const out = { key, rules: spec.rules, source: spec.source, conventions: TECHNO_CONVENTIONS, before: run(ds, null), afterRaw: run(ds, 'RAW'), after: run(ds, 'SPLIT'), afterSplitQ4: run(ds, 'SPLIT_Q4'), beforeTop1000: run(top, null), afterTop1000: run(top, 'SPLIT'), afterTop1000SplitQ4: run(top, 'SPLIT_Q4') };
  log(`${key} TECHNO: ${out.before.trades} -> RAW ${out.afterRaw.trades} / SPLIT ${out.after.trades} / SPLIT_Q4 ${out.afterSplitQ4.trades} trades`);
  return out;
}
export const TECHNO_METHODS = Object.freeze(Object.keys(TECHNO_RULES));
/** Gruppenindex (PIT-SIC3, gleichgewichtet, mindestens 5 Mitglieder) wie die Weinstein-Referenzstudie. */
export function buildTechnoGroups(ds, { classification, cikCandidates }) {
  const v = GROUP_VARIANTS.find((x) => x.id === TECHNO_CONVENTIONS.groupVariant);
  const membership = makeWeinsteinGroupMembership({ classification, cikCandidates, decision: { ref: v.ref, level: v.level, maxAgeDays: v.maxAgeDays, acceptedIdentityEvidence: v.acceptedIdentityEvidence } });
  return buildGroupStrength(ds, membership, { minMembers: v.minMembers });
}

/**
 * Engine-Stufe (Owner 29.11.2026: Verlust-Methoden verbessern, ohne die Grundmethode zu ändern). Nur Regeln, die die
 * Quelle selbst nennt und die bisher manuell blieben, je kumulativ ab der ehrlichen Basis (günstige Kosten, Tageskerze
 * optimistisch):
 *  E1 TECHNO  Auswahl laut Quelle (TECHNO_RULES);
 *  E2 MARKET  Marktlage laut Quelle: Darvas DAR-SF-MARKET und Morales/Kacher (BGU) „bestätigter Aufwärtstrend“ = SPY über
 *             steigender 200-Tage-Linie; Kullamägi = SMA10 > SMA20, beide steigend (KK_FIDELITY_RULES, FID);
 *  E3 SIZING  Positionsgröße laut Quelle: Darvas wenige große Positionen (5 × 20 %, DAR-B15 Konzentration);
 *             Kullamägi 1 % Risiko je Trade, höchstens 5 Positionen (KK-001, FID-4).
 * Turtle: E1 = Grenzen für korrelierte Positionen (TUR-LIMIT6/10) über die Korrelationsgruppen RAW-126-70-50.
 * Holy Grail: die Quelle nennt weder Markt- noch Auswahlregel; keine Stufe.
 */
export const ENGINE_SPECS = Object.freeze({
  DARVAS: Object.freeze({ techno: ['LEADER', 'GROUP', 'EARNINGS'], market: 'SPY_ABOVE_RISING_SMA200', sizing: Object.freeze({ mode: 'WEIGHT', weight: 0.20 }), maxOpenPositions: 5, source: 'DAR-SF-SELECTION, DAR-SF-MARKET, DAR-MR-SIZING (wenige konzentrierte Positionen)' }),
  KK_BREAKOUT: Object.freeze({ techno: ['LEADER'], market: 'KK_SMA10_SMA20_RISING', sizing: Object.freeze({ mode: 'RISK', riskFraction: 0.01 }), maxOpenPositions: 5, source: 'KK-SF-PRIORITY, KK Marktfilter (FID), KK-001/FID-4 Größe' }),
  BUYABLE_GAP_UP: Object.freeze({ techno: ['LEADER', 'EARNINGS'], market: 'SPY_ABOVE_RISING_SMA200', sizing: null, maxOpenPositions: null, source: 'MOKA-SF-BGU-CONTEXT, Kauf nur im bestätigten Aufwärtstrend' }),
});
export const ENGINE_METHODS = Object.freeze([...Object.keys(ENGINE_SPECS), 'TURTLE_S1', 'TURTLE_S2']);

/** Marktlage je Datum aus dem Benchmark (Schluss des Signaltags, kausal). */
export function marketDates(benchmark, rule) {
  if (rule === 'KK_SMA10_SMA20_RISING') return kkMarketOn(benchmark);
  const on = new Set(), c = benchmark.map((b) => b.close);
  const sma = (i, n) => { if (i < n - 1) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) { if (!fin(c[k])) return null; s += c[k]; } return s / n; };
  for (let i = 0; i < c.length; i++) { const m = sma(i, 200), m0 = sma(i - 20, 200); if (fin(m) && fin(m0) && c[i] > m && m > m0) on.add(benchmark[i].date); }
  return on;
}
/** Wrapper: Signal nur, wenn Auswahl (optional) und Marktlage (optional) erfüllt sind. */
export function gatedAdapter(inner, ds, prepared, { built = null, techno = null, market = null, counts = {} }) {
  const secOf = new Map(); for (const s of ds.securities) { const c = prepared.get(s.id); if (c) secOf.set(c, s); }
  return {
    ...inner, version: `${inner.version}+gated`,
    signalAt(ctx, i, c) {
      const st = inner.signalAt(ctx, i, c); if (!st) return null;
      const sec = secOf.get(ctx); if (!sec) return null;
      const d = sec.bars[i].date;
      counts.checked = (counts.checked || 0) + 1;
      if (market && !market.has(d)) { counts.MARKET_OFF = (counts.MARKET_OFF || 0) + 1; return null; }
      if (techno) { const r = technoCheck(sec, d, built, techno); if (!r.pass) { counts.TECHNO_FAILED = (counts.TECHNO_FAILED || 0) + 1; return null; } }
      counts.passed = (counts.passed || 0) + 1;
      return st;
    },
  };
}
export function compareEngine(ds, key, { built, window = L.WINDOW, log = () => {} } = {}) {
  if (key === 'TURTLE_S1' || key === 'TURTLE_S2') {
    const system = key === 'TURTLE_S1' ? 'S1' : 'S2', P = { ...TURTLE_PARAMS, unitRiskFraction: TURTLE_STOCK_RISK };
    const groupsOf = createCorrelationGroupProvider(ds, CORRELATION_VARIANTS[0], { unknownPolicy: 'REPORT_ONLY' }).groupsOf;
    const run = (g) => { const r = runTurtle(ds, { system, from: window.from, to: window.to, scenario: 'S0_LAST_PRICE', slippageBps: COSTS.LOW.slippageBps, commissionBps: COSTS.LOW.commissionBps, entryBarOrder: 'OPTIMISTIC_CERTAIN_RULE', P, groupsOf: g }); return pick(summarizeRun({ run: r, trades: r.positionTrades.map((t) => ({ status: 'CLOSED', pnl: t.pnl })), metricTrades: r.positionTrades }, ds), r); };
    const out = { key, steps: { E0_BASE: run(null), E1_CORRELATION_LIMITS: run(groupsOf) }, source: 'TUR-LIMIT6 / TUR-LIMIT10 (Korrelationsgruppen RAW-126-COMPLETE-70-50)' };
    log(`${key} ENGINE: ${out.steps.E0_BASE.trades} -> ${out.steps.E1_CORRELATION_LIMITS.trades} trades`);
    return out;
  }
  const spec = ENGINE_SPECS[key], lc = SF5_LIFECYCLES.find((x) => x.key === key);
  if (!spec || !lc) throw new Error(`NO_ENGINE_SPEC ${key}`);
  const base = { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' };
  const market = spec.market ? marketDates(ds.benchmark, spec.market) : null;
  const run = ({ techno = null, mkt = null, sizing = null, maxOpen = null }) => {
    const cfg = sizing ? { ...base, sizing } : base, prepared = prepareAll(ds, lc.adapter, cfg), counts = {};
    const adapter = techno || mkt ? gatedAdapter(lc.adapter, ds, prepared, { built, techno, market: mkt, counts }) : lc.adapter;
    const policy = { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW, ...(maxOpen ? { maxOpenPositions: maxOpen } : {}) };
    const r = runResearchLifecycle(ds, { adapter, config: cfg, policy, prepared, from: window.from, to: window.to });
    return { ...pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r), filter: counts };
  };
  const steps = { E0_BASE: run({}) };
  steps.E1_TECHNO = run({ techno: spec.techno });
  steps.E2_MARKET = run({ techno: spec.techno, mkt: market });
  if (spec.sizing || spec.maxOpenPositions) steps.E3_SIZING = run({ techno: spec.techno, mkt: market, sizing: spec.sizing, maxOpen: spec.maxOpenPositions });
  log(`${key} ENGINE: ${steps.E0_BASE.trades} -> ${Object.values(steps).at(-1).trades} trades`);
  return { key, source: spec.source, spec, marketShare: market ? market.size / ds.benchmark.length : null, steps };
}

/**
 * Kullamägi-Stufe: die Auswahl der 1–2 % stärksten Titel (KK-005), die der Live-Scanner über die Owner-Entscheidung O-6
 * schon anwendet (KK_MOMENTUM_INTERPRETATION: bestes 1/3/6-Monats-Perzentil >= 98 im Forschungsuniversum am
 * Signaltag), war im Backtest nur Rangfolge ohne Wirkung. Hier wirkt sie als Filter, mit denselben Zahlen wie live.
 * Schwelle je Datum und Fenster: Wert an Rang ceil(0.98 * (n - 1)) der aufsteigend sortierten Renditen aller Titel,
 * die an diesem Tag im Forschungsuniversum sind (kausal, nur Schlusskurse bis zum Signaltag).
 */
export function momentumThresholds(ds, { universe = RESEARCH_UNIVERSE, threshold = KK_MOMENTUM_INTERPRETATION.threshold, P = KK_PARAMS } = {}) {
  const W = [P.momentumSessions.m1, P.momentumSessions.m3, P.momentumSessions.m6], q = threshold / 100;
  const dates = [...new Set(ds.securities.flatMap((s) => s.bars.map((b) => b.date)))].sort();
  const ptr = new Int32Array(ds.securities.length), out = new Map(), vals = [[], [], []];
  for (const d of dates) {
    vals[0].length = vals[1].length = vals[2].length = 0;
    ds.securities.forEach((s, k) => {
      let i = ptr[k]; const bars = s.bars;
      while (i < bars.length && bars[i].date < d) i++;
      ptr[k] = i;
      if (i >= bars.length || bars[i].date !== d || !eligibleAtPriorSession(bars, i + 1, universe)) return;
      const c = bars[i].close; if (!fin(c)) return;
      W.forEach((n, w) => { if (i >= n && bars[i - n].close > 0) vals[w].push(c / bars[i - n].close - 1); });
    });
    out.set(d, vals.map((v) => { if (v.length < 2) return null; v.sort((a, b) => a - b); return v[Math.ceil(q * (v.length - 1))]; }));
  }
  return { windows: W, threshold, thresholds: out };
}
export function momentumPass(bars, i, mt) {
  const th = mt.thresholds.get(bars[i]?.date), c = bars[i]?.close;
  if (!th || !fin(c)) return false;
  return mt.windows.some((n, w) => th[w] !== null && i >= n && bars[i - n].close > 0 && c / bars[i - n].close - 1 >= th[w]);
}
function momentumAdapter(inner, ds, prepared, mt, counts, market = null) {
  const secOf = new Map(); for (const s of ds.securities) { const c = prepared.get(s.id); if (c) secOf.set(c, s); }
  return {
    ...inner, version: `${inner.version}+kk-p98`,
    signalAt(ctx, i, c) {
      const st = inner.signalAt(ctx, i, c); if (!st) return null;
      const sec = secOf.get(ctx); if (!sec) return null;
      counts.checked = (counts.checked || 0) + 1;
      if (market && !market.has(sec.bars[i].date)) { counts.MARKET_OFF = (counts.MARKET_OFF || 0) + 1; return null; }
      if (!momentumPass(sec.bars, i, mt)) { counts.BELOW_P98 = (counts.BELOW_P98 || 0) + 1; return null; }
      counts.passed = (counts.passed || 0) + 1;
      return st;
    },
  };
}
export const KK_STEPS = Object.freeze({
  K0_REF: 'Referenz wie bisher (jeder Ausbruch nach dem Setup-Ersatz)',
  K1_MOMENTUM_P98: 'nur die 1–2 % stärksten (KK-005, Lesart O-6 wie live)',
  K2_P98_MARKET: 'dazu Marktlage KK (Index über steigender 10/20-Tage-Linie)',
  K3_P98_CLOSE_ENTRY: 'P98, Kauf am Schluss des Ausbruchstags (KK-012 wörtlich, vorab registrierte Variante)',
  K4_P98_MARKET_CLOSE_ENTRY: 'P98, Marktlage und Kauf am Schluss des Ausbruchstags',
});
export function compareKk(ds, { window = L.WINDOW, log = () => {}, mt = momentumThresholds(ds) } = {}) {
  const lc = SF5_LIFECYCLES.find((x) => x.key === 'KK_BREAKOUT'), ref = variantConfig(lc, { id: 'REF', changes: {} });
  const market = marketDates(ds.benchmark, 'KK_SMA10_SMA20_RISING');
  const run = ({ p98 = false, mkt = false, close = false, costs = COSTS.LOW }) => {
    const cfg = close ? { ...ref, entryTiming: 'BREAKOUT_DAY_CLOSE' } : ref, prepared = prepareAll(ds, lc.adapter, cfg), counts = {};
    const adapter = p98 ? momentumAdapter(lc.adapter, ds, prepared, mt, counts, mkt ? market : null) : lc.adapter;
    const r = runResearchLifecycle(ds, { adapter, config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...costs }, prepared, from: window.from, to: window.to });
    return { ...pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r), filter: counts };
  };
  const steps = {
    K0_REF: run({}),
    K1_MOMENTUM_P98: run({ p98: true }),
    K2_P98_MARKET: run({ p98: true, mkt: true }),
    K3_P98_CLOSE_ENTRY: run({ p98: true, close: true }),
    K4_P98_MARKET_CLOSE_ENTRY: run({ p98: true, mkt: true, close: true }),
  };
  log(`KK_BREAKOUT KK: ${steps.K0_REF.trades} -> ${steps.K1_MOMENTUM_P98.trades} trades (P98)`);
  const lcRun = (adapter, cfg, mkt = false) => {
    const prepared = prepareAll(ds, adapter, cfg), counts = {};
    const a = mkt ? gatedAdapter(adapter, ds, prepared, { market, counts }) : adapter;
    const r = runResearchLifecycle(ds, { adapter: a, config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW }, prepared, from: window.from, to: window.to });
    return pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r);
  };
  const episodicPivot = Object.fromEntries(EP_VARIANTS.map((v) => [v.id, lcRun(KK_EP_ADAPTER, v.config)]));
  episodicPivot['REF+MARKET'] = lcRun(KK_EP_ADAPTER, EP_VARIANTS[0].config, true);
  log(`KK EP: ${episodicPivot.REF.trades} trades`);
  const parabolicLong = Object.fromEntries(PL_VARIANTS.map((v) => [v.id, lcRun(KK_PL_ADAPTER, v.config)]));
  const parabolicShort = Object.fromEntries(PS_VARIANTS.map((v) => {
    const r = runParabolicShort(ds, { cfg: v.config, from: window.from, to: window.to, slippageBps: COSTS.LOW.slippageBps, commissionBps: COSTS.LOW.commissionBps });
    return [v.id, pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r)];
  }));
  log(`KK PS: ${parabolicShort.REF.trades} trades`);
  return { key: 'KK_BREAKOUT', source: 'KK-005 über KK_MOMENTUM_INTERPRETATION (O-6), KK-012, KK-Marktfilter; EP/PS/PL kk-ep-parabolic.mjs', interpretation: KK_MOMENTUM_INTERPRETATION.id, setupsVersion: KK_EP_PS_VERSION, costs: 'LOW', stepsDescribed: KK_STEPS, steps, episodicPivot, parabolicLong, parabolicShort };
}

/**
 * Swing-Leader (30.12.2026): O'Neil, Kell, Luk und Leader-Rücksetzer kumulativ mit den Regeln aus SWING_RULES; dazu dieselbe
 * RS- und Marktauswahl auf vorhandene Methoden. Kosten LOW, Tageskerze PESSIMISTIC (enge Stopps). Alles vor dem Lauf festgelegt.
 */
export function swingAdapter(inner, ds, prepared, { th = null, rs = null, market = null, growth = null, techno = null, unknownGroupPasses = false, built = null, counts = {} }) {
  const secOf = new Map(); for (const s of ds.securities) { const c = prepared.get(s.id); if (c) secOf.set(c, s); }
  const no = (k) => { counts[k] = (counts[k] || 0) + 1; return null; };
  return {
    ...inner, version: `${inner.version}+swing`,
    signalAt(ctx, i, c) {
      const st = inner.signalAt(ctx, i, c); if (!st) return null;
      const sec = secOf.get(ctx); if (!sec) return null;
      const d = sec.bars[i].date; counts.checked = (counts.checked || 0) + 1;
      if (market && !market.has(d)) return no('MARKET_OFF');
      if (rs && !rsPass(sec.bars, i, th, rs)) return no('RS_BELOW');
      if (growth && !minerviniEarningsCheck(sec, d, 'SPLIT_Q4', { epsYoyAbove: growth.eps, revenueYoyAbove: growth.revenue }).pass) return no('GROWTH_FAILED');
      if (techno && !technoCheck(sec.sourceId ? { ...sec, id: sec.sourceId } : sec, d, built, techno, { unknownGroupPasses }).pass) return no('GROUP_FAILED');
      counts.passed = (counts.passed || 0) + 1; return st;
    },
  };
}
export function compareSwing(ds, key, { built, th = rsThresholds(ds), window = L.WINDOW, log = () => {} } = {}) {
  const top = topByDollarVolumeAtEnd(survivorsOnly(ds), { to: window.to });
  const overlay = SWING_OVERLAY.includes(key), lc = overlay ? SF5_LIFECYCLES.find((x) => x.key === key) : null;
  const inner = overlay ? lc?.adapter : SWING_ADAPTERS[key]; if (!inner) throw new Error(`UNKNOWN_METHOD ${key}`);
  const ref = overlay ? { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' } : SWING_VARIANTS[key][0].config;
  const rules = overlay ? { rs: 90, market: [21, 50], growth: null } : SWING_RULES[key];
  const market = rules.market === 'SMA200' ? marketDates(ds.benchmark, 'SPY_ABOVE_RISING_SMA200') : emaMarketDates(ds.benchmark, rules.market);
  const prep = new Map(), prepOf = (cfg) => { if (!prep.has(cfg)) prep.set(cfg, prepareAll(ds, inner, cfg)); return prep.get(cfg); };
  const run = (f, { d = ds, cfg = ref, costs = COSTS.LOW, ranked = false } = {}) => {
    const prepared = d === ds ? prepOf(cfg) : subset(prepOf(cfg), d), counts = {};
    let a = swingAdapter(inner, d, prepared, { th, built, counts, ...f });
    if (ranked) a = rankedAdapter(a, d, cfg, prepared);
    const r = runResearchLifecycle(d, { adapter: a, config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...costs }, prepared, from: window.from, to: window.to });
    return { ...pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r), filter: counts };
  };
  const group = overlay ? { techno: ['GROUP'], unknownGroupPasses: true } : { techno: ['LEADER', 'GROUP'] };
  const steps = {}, note = (id, v) => { steps[id] = v; log(`${key} ${id}: ${v.trades} trades`); };
  let f = {}; note('S0_BASE', run(f));
  f = { ...f, rs: rules.rs }; note('S1_RS', run(f));
  f = { ...f, market }; note('S2_MARKET', run(f));
  if (rules.growth) { f = { ...f, growth: rules.growth }; note('S3_GROWTH', run(f)); }
  const full = f, withGroup = { ...f, ...group };
  if (built) note('S4_GROUP', run(withGroup));
  note('S5_RANKED', run(full, { ranked: true }));
  // dieselbe volle Regel: Kosten wie die Referenz, und (mit heutigem Wissen, geschönt) nur die heute 1.000 größten
  note('X_COST_REF', run(full, { costs: COSTS.REF }));
  note('X_TOP1000_NOW', run(full, { d: top }));
  if (overlay) { note('X_MARKET_ONLY', run({ market })); if (built) note('X_GROUP_ONLY', run(group)); }
  else {
    note('X_INTRABAR_OPTIMISTIC', run(full, { cfg: { ...ref, intrabarOrder: 'OPTIMISTIC' } }));
    for (const v of SWING_VARIANTS[key].slice(1)) { prep.clear(); note(`V_${v.id}`, run(full, { cfg: v.config })); }
  }
  return { key, version: SWING_VERSION, rules, overlay, costs: 'LOW', marketShare: market.size / ds.benchmark.length, steps };
}

/**
 * Reihenfolge-Probe (30.12.2026): bei mehr Signalen als Geld entscheidet die neutrale Reihenfolge fillRank(Datum, id), welche
 * Titel gekauft werden. Dieselbe Regel mit n anderen Reihenfolgen (nur die id bekommt ein Präfix, Engine unverändert) zeigt,
 * wie viel eines Ergebnisses Zufall dieser Auswahl ist. Lauf 0 ist die Reihenfolge der Referenz.
 */
export const ORDER_CASES = Object.freeze({
  KELL_CYCLE: Object.freeze({ S1_RS: { rs: 90 }, S1_RS_COST_REF: { rs: 90, costs: 'REF' }, S2_MARKET: { rs: 90, market: [10] } }),
  ONEIL_CANSLIM: Object.freeze({ S1_RS: { rs: 80 } }),
  LEADER_PULLBACK: Object.freeze({ S0_BASE: {}, S1_RS: { rs: 90 } }),
  POCKET_PIVOT: Object.freeze({ S0_BASE: {}, X_GROUP_ONLY: { group: true } }),
  WEINSTEIN_INVESTOR: Object.freeze({ S0_BASE: {}, X_GROUP_ONLY: { group: true }, X_GROUP_MARKET: { group: true, market: [21, 50] } }),
});
export const reorderedDataset = (ds, k) => (k === 0 ? ds : { ...ds, securities: ds.securities.map((s) => ({ ...s, id: `o${k}~${s.id}`, sourceId: s.id })) });
export function compareOrder(ds, key, { built = null, th = rsThresholds(ds), window = L.WINDOW, orders = 12, log = () => {} } = {}) {
  const lc = SF5_LIFECYCLES.find((x) => x.key === key), inner = SWING_ADAPTERS[key] ?? lc.adapter;
  const cfg = SWING_ADAPTERS[key] ? SWING_VARIANTS[key][0].config : { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' };
  const prep0 = prepareAll(ds, inner, cfg), steps = {};
  for (const [id, c] of Object.entries(ORDER_CASES[key])) {
    const market = c.market ? emaMarketDates(ds.benchmark, c.market) : null, runs = [];
    for (let k = 0; k < orders; k++) {
      const d = reorderedDataset(ds, k), prepared = k === 0 ? prep0 : new Map([...prep0].map(([sid, x]) => [`o${k}~${sid}`, x]));
      const a = swingAdapter(inner, d, prepared, { th, rs: c.rs ?? null, market, built, ...(c.group ? { techno: ['GROUP'], unknownGroupPasses: true } : {}) });
      const r = runResearchLifecycle(d, { adapter: a, config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...COSTS[c.costs ?? 'LOW'] }, prepared, from: window.from, to: window.to });
      const x = pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r);
      runs.push({ trades: x.trades, hitRate: x.hitRate, cagr: x.cagr, maxDrawdown: x.maxDrawdown, sharpe: x.sharpe, annualReturns: x.annualReturns, reconciliation: x.reconciliation });
    }
    steps[id] = { trades: runs.reduce((n, x) => n + x.trades, 0), runs };
    log(`${key} ${id}: ${steps[id].trades} trades`);
  }
  return { key, orders, steps };
}

/**
 * Cash-Probe (31.12.2026): kompletter Ausstieg bei schwachem Nasdaq. Je Methode dieselbe Auswahl mit fünf Marktregeln aus QQQ, der
 * Regel CASH aus SPY und einem Placebo (CASH-Folge verschoben), jeweils über dieselben Kaufreihenfolgen. Vorab festgelegt.
 * Die Auswahl wird einmal je Balken bestimmt; Titel ohne ein einziges Signal entfallen (sie können nie gehandelt werden).
 */
export const CASH_CASES = Object.freeze({
  LEADER_MIX: Object.freeze({ rs: 90, maxOpen: 10 }),
  LEADER_MIX_STOP7: Object.freeze({ of: 'LEADER_MIX', rs: 90, maxOpen: 10, config: Object.freeze({ stopMax: 0.07 }) }),
  KELL_CYCLE: Object.freeze({ rs: 90 }),
  ONEIL_CANSLIM: Object.freeze({ rs: 80 }),
  WEINSTEIN_INVESTOR: Object.freeze({ group: true }),
  POCKET_PIVOT: Object.freeze({}),
});
export const CASH_STEPS = Object.freeze(['NONE', 'CASH', 'BLOCK', 'CASH_FAST', 'CASH_200', 'CASH_PLACEBO', 'CASH_SPY', 'CASH_200_PLACEBO']);
export function marketAdapter(inner, gated, dateOf, states) {
  return {
    ...inner, version: `${inner.version}+market`,
    signalAt(ctx, i) { const st = gated.get(ctx)?.get(i); return st && states.get(dateOf(ctx, i))?.buy ? st : null; },
    onClose(pos, ctx, i, api, cfg) {
      if (states.get(dateOf(ctx, i))?.exit) { api.scheduleExit(1, 'MARKET_TO_CASH'); return; }
      inner.onClose(pos, ctx, i, api, cfg);
    },
  };
}
export function compareCash(ds, key, { qqq, built = null, th = rsThresholds(ds), window = L.WINDOW, orders = 8, log = () => {}, outOfTime = () => false } = {}) {
  const c = CASH_CASES[key], base = c.of ?? key, lc = SF5_LIFECYCLES.find((x) => x.key === base);
  const inner = base === 'LEADER_MIX' ? LEADER_MIX_ADAPTER : SWING_ADAPTERS[base] ?? lc.adapter;
  const cfg = base === 'LEADER_MIX' ? { ...LEADER_MIX_CONFIG, ...c.config } : SWING_ADAPTERS[base] ? SWING_VARIANTS[base][0].config : { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' };
  const all = prepareAll(ds, inner, cfg), filter = swingAdapter(inner, ds, all, { th, rs: c.rs ?? null, built, ...(c.group ? { techno: ['GROUP'], unknownGroupPasses: true } : {}) });
  const gated = new Map(), barsOf = new Map(), prep0 = new Map();
  for (const s of ds.securities) {
    const ctx = all.get(s.id); if (!ctx) continue;
    const m = new Map();
    for (let i = 0; i < s.bars.length; i++) { if (s.bars[i].date < window.from || s.bars[i].date > window.to) continue; const st = filter.signalAt(ctx, i, cfg); if (st) m.set(i, st); }
    if (m.size) { gated.set(ctx, m); barsOf.set(ctx, s.bars); prep0.set(s.id, ctx); }
  }
  all.clear();
  const base0 = { ...ds, securities: ds.securities.filter((s) => prep0.has(s.id)) }, dateOf = (ctx, i) => barsOf.get(ctx)[i].date;
  const dates = ds.calendar.filter((d) => d >= window.from && d <= window.to), cash = marketStates(qqq, 'CASH'), slow = marketStates(qqq, 'CASH_200');
  const missing = dates.filter((d) => !cash.has(d)); if (missing.length > 5) throw new Error(`QQQ_DATES_MISSING ${missing.length}`);
  const statesOf = (step, k) => (step === 'CASH_SPY' ? marketStates(ds.benchmark, 'CASH') : step.endsWith('_PLACEBO') ? shiftedStates(step === 'CASH_PLACEBO' ? cash : slow, dates, Math.round(((k + 1) / (orders + 1)) * dates.length)) : marketStates(qqq, step));
  const steps = {};
  for (const step of CASH_STEPS) {
    if (outOfTime()) { log(`${key} ${step}: SKIPPED_TIME_BUDGET`); steps[step] = { trades: null, runs: [], skipped: 'TIME_BUDGET' }; continue; }
    const runs = [];
    for (let k = 0; k < orders; k++) {
      const d = reorderedDataset(base0, k), prepared = k === 0 ? prep0 : new Map([...prep0].map(([sid, x]) => [`o${k}~${sid}`, x]));
      const r = runResearchLifecycle(d, { adapter: marketAdapter(inner, gated, dateOf, statesOf(step, k)), config: cfg, policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...COSTS.LOW, ...(c.maxOpen ? { maxOpenPositions: c.maxOpen } : {}) }, prepared, from: window.from, to: window.to });
      const x = pick(summarizeRun({ run: r, trades: r.trades, metricTrades: r.trades.filter((t) => t.status === 'CLOSED') }, ds), r);
      runs.push({ trades: x.trades, hitRate: x.hitRate, cagr: x.cagr, maxDrawdown: x.maxDrawdown, sharpe: x.sharpe, exposure: x.exposure, annualReturns: x.annualReturns, reconciliation: x.reconciliation, marketExits: r.trades.filter((t) => t.exitReason === 'MARKET_TO_CASH').length });
    }
    steps[step] = { trades: runs.reduce((n, x) => n + x.trades, 0), runs };
    log(`${key} ${step}: ${steps[step].trades} trades`);
  }
  return { key, orders, population: base0.securities.length, buyShare: dates.filter((d) => cash.get(d)?.buy).length / dates.length, steps };
}

/** Methoden-Labor (01.01.2027): alle Methoden mit allen Stellschrauben, Auswahl nur auf 2016–2020 (method-lab.mjs). */
export const LAB_METHODS = Object.freeze(['DARVAS', 'KK_BREAKOUT', 'KK_EP', 'POCKET_PIVOT', 'BUYABLE_GAP_UP', 'WEINSTEIN_INVESTOR', 'WEINSTEIN_TRADER', 'HOLY_GRAIL_W_RAS97', 'MINERVINI_SEPA', 'MINERVINI_POWER_PLAY', 'TURTLE_S1', 'TURTLE_S2', 'ONEIL_CANSLIM', 'KELL_CYCLE', 'LUK_PULLBACK', 'LEADER_PULLBACK', 'LEADER_MIX', 'KK_PARABOLIC_LONG', 'KK_PARABOLIC_SHORT']);
const LAB_BASE = Object.freeze({ WEINSTEIN_INVESTOR: 'GROUP', WEINSTEIN_TRADER: 'GROUP', ONEIL_CANSLIM: 'RS80', KELL_CYCLE: 'RS90', LUK_PULLBACK: 'RS90', LEADER_PULLBACK: 'RS90', LEADER_MIX: 'RS90' });
export function labMethodOf(ds, key, { window = L.WINDOW } = {}) {
  const lc = SF5_LIFECYCLES.find((x) => x.key === key);
  if (lc) return adapterMethod(key, lc.adapter, { ...variantConfig(lc, { id: 'REF', changes: {} }), intrabarOrder: 'OPTIMISTIC' });
  if (SWING_ADAPTERS[key]) return adapterMethod(key, SWING_ADAPTERS[key], SWING_VARIANTS[key][0].config);
  if (key === 'LEADER_MIX') return adapterMethod(key, LEADER_MIX_ADAPTER, { ...LEADER_MIX_CONFIG, stopMax: 0.07 }, { maxOpen: 10 });
  if (key === 'KK_EP') return adapterMethod(key, KK_EP_ADAPTER, EP_VARIANTS[0].config);
  if (key === 'KK_PARABOLIC_LONG') return adapterMethod(key, KK_PL_ADAPTER, PL_VARIANTS[0].config);
  if (key.startsWith('TURTLE_')) return turtleMethod(key.slice(7));
  const strategy = key === 'MINERVINI_SEPA' ? 'SEPA' : 'POWER_PLAY';
  return minerviniMethod(strategy, buildSetupIndex(ds, strategy, { from: window.from }), { ...MIN_REFERENCE_CONFIG, intrabarOrder: 'OPTIMISTIC' });
}
export function labContext(ds, { qqq, rate = null, built = null, th = rsThresholds(ds, { percentiles: [80, 90, 95] }), earnings = null, window = L.WINDOW } = {}) {
  const dates = ds.calendar.filter((d) => d >= window.from && d <= window.to), missing = dates.filter((d) => !qqq.some((b) => b.date === d)).length; if (missing > 5) throw new Error(`QQQ_DATES_MISSING ${missing}`);
  const ctx = makeLevers({
    qqq, spy: ds.benchmark, dates, breadth: breadthAbove200(ds), rs: th, earnings, interest: rate ? dailyInterest(dates, rate) : null, weekKey: isoWeekKey,
    growth: (s, d, eps, rev) => minerviniEarningsCheck(s, d, 'SPLIT_Q4', { epsYoyAbove: eps, revenueYoyAbove: rev }).pass,
    ...(built ? { techno: (s, d, rules, unknown) => technoCheck(s, d, built, rules, { unknownGroupPasses: unknown }).pass, groupOf: (id, d) => leadFn(built)(id, d).group ?? null, top: topGroups(built) } : {}),
  });
  return { ...ctx, short: shortLevers({ qqq, spy: ds.benchmark, earnings }) };
}
export function compareLab(ds, key, ctx, { built = null, window = L.WINDOW, log = () => {}, outOfTime = () => false, orders, rounds } = {}) {
  if (key === 'KK_PARABOLIC_SHORT') return labShort(buildShortPlan(ds, window), ctx.short, { log, outOfTime, ...(orders ? { orders } : {}), ...(rounds ? { rounds } : {}) });
  const method = labMethodOf(ds, key, { window }), plan = buildPlan(ds, method, window), own = LAB_BASE[key];
  if (own && ctx.levers.select[own]) method.base = ctx.levers.select[own]; else if (own) throw new Error(`LAB_BASE_MISSING ${own}`);
  const controls = { ...ctx.controls }, spec = ENGINE_SPECS[key];
  if (spec && built) { const on = marketDates(ds.benchmark, spec.market); controls.LIVE_RULES = () => ({ filters: [(g, x) => on.has(x.bars[g.i].date), (g, x) => technoCheck(x.s, x.bars[g.i].date, built, spec.techno).pass] }); }
  return labMethod(plan, method, { levers: ctx.levers, controls }, { log, outOfTime, ...(orders ? { orders } : {}), ...(rounds ? { rounds } : {}) });
}

/**
 * Endketten des Labors, unverändert aus den Läufen übernommen (jeweils letzte Runde der H1-Suche). '__2' = Zwischenstand, der erst nach
 * Blick auf H2 auffiel: nur zur Einordnung, kein vorab festgelegtes Ergebnis.
 */
export const LAB_FINALS = Object.freeze({
  WEINSTEIN_INVESTOR: ['rank:RANK_LIQUID', 'select:LIQUID_20M', 'exit:HOLD_126', 'size:EW10'], KELL_CYCLE: ['exit:SMA50', 'size:RISK_1', 'select:ABOVE_200'],
  ONEIL_CANSLIM: ['stop:STOP_ATR3', 'market:CASH_200', 'size:EW5', 'exit:EMA21'], ONEIL_CANSLIM__2: ['stop:STOP_ATR3', 'market:CASH_200'],
  MINERVINI_SEPA: ['build:ADD_PULLBACK', 'exit:SMA200', 'market:BLOCK', 'guard:TIME_20'], TURTLE_S2: ['market:SPY_200', 'exit:HOLD_126'], POCKET_PIVOT: ['select:RS80'],
  WEINSTEIN_TRADER: ['rank:RANK_LIQUID', 'build:PYR_WIDE', 'select:LIQUID_20M', 'exit:HOLD_126'], MINERVINI_POWER_PLAY: ['build:PYR_WIDE'], TURTLE_S1: ['market:CASH', 'stop:STOP_ATR2'],
  KK_BREAKOUT: ['exit:SMA200', 'select:CALM', 'build:PYR_503020', 'market:BLOCK'], KK_EP: ['exit:CHANDELIER_5', 'rank:RANK_LIVELY', 'select:LIQUID_20M', 'size:RISK_1'], DARVAS: ['rank:RANK_LIVELY', 'exit:EMA21', 'select:LIVELY', 'market:BLOCK'],
  LUK_PULLBACK: ['exit:SMA200', 'select:LIQUID_20M', 'size:RISK_1'], LEADER_PULLBACK: ['exit:HOLD_20', 'rank:RANK_LIVELY'], LEADER_MIX: ['market:BLOCK', 'size:EW10'],
  BUYABLE_GAP_UP: ['stop:STOP_15', 'select:GROUP', 'rank:RANK_LIVELY'], HOLY_GRAIL_W_RAS97: ['exit:HOLD_126', 'market:STAGED', 'rank:RANK_LIQUID', 'guard:BREAKEVEN_10'],
  KK_PARABOLIC_LONG: ['size:EW5', 'earnings:NO_BUY_10', 'stop:STOP_ATR3'], KK_PARABOLIC_SHORT: ['target:HOLD_1', 'size:RISK_1', 'stop:STOP_5', 'streak:STREAK_1'],
});
/** SPY mit Dividenden in denselben Abschnitten wie die Ketten (gleiche Kennzahlfunktion). */
export function spyMetrics(ds, { window = L.WINDOW } = {}) {
  const r = ds.spyTR.filter((x) => x.date >= window.from && x.date <= window.to); return labMetrics(r.map((x) => x.date), r.map((x) => x.value));
}
export function compareLabCheck(ds, name, ctx, { window = L.WINDOW, log = () => {}, outOfTime = () => false, chain = LAB_FINALS[name], opts = {} } = {}) {
  const key = name.split('__')[0], o = { log, outOfTime, ...opts };
  if (key === 'KK_PARABOLIC_SHORT') return checkShort(buildShortPlan(ds, window), ctx.short, chain, o);
  const method = labMethodOf(ds, key, { window }), own = LAB_BASE[key]; if (own) { if (!ctx.levers.select[own]) throw new Error(`LAB_BASE_MISSING ${own}`); method.base = ctx.levers.select[own]; }
  return checkChain(buildPlan(ds, method, window), method, ctx, chain, o);
}

export function publicPart(result) {
  return { schema: 'st-diagnose-public-1.0.0', ...LABEL, receipt: result.receipt, methods: Object.fromEntries(Object.entries(result.methods).map(([k, m]) => [k, m.search ? { signals: m.signals, trades: m.base.trades, levers: Object.keys(m.levers).length, rounds: m.search.length }
    : m.random ? { trades: m.final.trades, chainLength: m.chain.length, randomChains: m.random.n }
    : m.steps
    ? { population: m.population, steps: Object.fromEntries(Object.entries(m.steps).map(([s, x]) => [s, { trades: x.trades ?? null }])) }
    : m.before ? { rules: m.rules, tradesBefore: m.before.trades, tradesAfter: m.after.trades }
    : m.steps && m.source ? { steps: Object.fromEntries(Object.entries(m.steps).map(([k2, x]) => [k2, { trades: x.trades ?? null }])) }
    : { population: m.population, tradesAll: m.honest?.trades ?? null, tradesTop1000: m.top1000?.trades ?? null }])) };
}

/** Braucht dieser Lauf Branchengruppen? Dieselbe Antwort steuert die CIK-Zuordnung und den Gruppenbau. */
export const needsGroups = (kind, methods) => kind === 'lab' || kind === 'labcheck' || kind === 'swing' || kind === 'order' || (kind === 'cash' && methods.some((m) => CASH_CASES[m].group)) || (kind === 'techno' && methods.some((m) => TECHNO_RULES[m].rules.some((x) => x !== 'EARNINGS'))) || (kind === 'engine' && methods.some((m) => ENGINE_SPECS[m]?.techno));

async function main() {
  const argv = process.argv.slice(2), arg = argOf(argv), die = (c, n = 2) => { console.error(c); process.exit(n); };
  if (L.WINDOW_NAME !== 'DEV') die('HOLDOUT_NOT_PERMITTED');
  const snapshotId = arg('--snapshot');
  if (!/^sts1-[0-9a-f]{32}$/.test(snapshotId || '')) die('SNAPSHOT_REQUIRED');
  const OUT = S.assertOutsideRepo(arg('--out'), ROOT);
  const reviewerPem = arg('--reviewer-key') ? fs.readFileSync(arg('--reviewer-key'), 'utf8') : null;
  if (!reviewerPem || !/BEGIN PUBLIC KEY/.test(reviewerPem)) die('REVIEWER_KEY_REQUIRED');
  const kind = arg('--kind') || 'waterfall';
  if (!['waterfall', 'top1000', 'techno', 'engine', 'kk', 'swing', 'order', 'cash', 'lab', 'labcheck'].includes(kind)) die('KIND_INVALID');
  const allowed = kind === 'labcheck' ? Object.keys(LAB_FINALS) : kind === 'lab' ? LAB_METHODS : kind === 'cash' ? Object.keys(CASH_CASES) : kind === 'order' ? Object.keys(ORDER_CASES) : kind === 'swing' ? SWING_METHODS : kind === 'kk' ? ['KK_BREAKOUT'] : kind === 'top1000' ? TOP1000_METHODS : kind === 'techno' ? TECHNO_METHODS : kind === 'engine' ? ENGINE_METHODS : DIAG_METHODS;
  const methods = (arg('--methods') || allowed.join(',')).split(',').filter(Boolean);
  for (const m of methods) if (!allowed.includes(m)) die(`METHOD_INVALID ${m}`);
  const t0 = Date.now(), log = (m) => console.log(`[st-hist-top5 +${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
  const K = await import('../../snapshot/contract.mjs');
  const { LIVE_IO, loadPitData } = await import('../../validation/analyze-methods.mjs');
  const { createSnapshotStore } = await import('../../snapshot/store.mjs');
  const { openSnapshot, verifyAgainstManifest, CANONICAL_LOAD } = await import('../../snapshot/snapshot.mjs');
  const opened = await openSnapshot({ store: createSnapshotStore({ driver: await LIVE_IO.createDriver(), smoke: false }), snapshotId, requireRestoreReceipt: true });
  const pit = await loadPitData({ LIMIT: opened.manifest.capture.limit || 0, ...CANONICAL_LOAD, io: opened.io, log });
  const v = verifyAgainstManifest(opened.manifest, pit, { replay: false });
  if (v.codeVersionChanged && !(argv.includes('--allow-code-version-change') && v.datasetVerified === 'EXACT')) die('INPUT_INTEGRITY_FAILURE: CODE_VERSION_CHANGED', 3);
  const buf = await (await opened.io.createDriver()).get(pit.mine.seriesPrefix + '_validation/sec-pit-r12.json.gz');
  if (!buf || !buf.length) die('SEC_PIT_MISSING', 3);
  const secPit = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
  const ds0 = datasetFromPit(pit); attachSecPit(ds0, secPit);
  const datasetSha256 = K.sha256(K.canonicalJson(v.dataset));
  // Speicher: CIK-Kandidaten aus den Segmenten jetzt, danach die Rohreihen freigeben (ds0 trägt eigene Bars)
  const cikCandidates = needsGroups(kind, methods) ? cikCandidatesFromSegments(pit.segs, Object.fromEntries(Object.entries(secPit).map(([k, v]) => [k, { cik: v.cik, how: v.how }]))) : null;
  for (const seg of pit.segs) seg.raw = null;
  const qa = S.applyQuarantine(ds0, { mode: 'DQ-K5-BOOK' });
  log(`universe A: ${ds0.securities.length} segments`);
  const result = { schema: 'st-diagnose-result-1.0.0', ...LABEL, window: { name: L.WINDOW_NAME, ...L.WINDOW }, costs: COSTS, steps: STEPS, quarantine: qa.census, methods: {} };
  result.kind = kind;
  let built = null;
  if (needsGroups(kind, methods)) {
    const { loadSicHistory } = await import('../../../core/load-sic-history.mjs');
    const classification = loadSicHistory({ ciks: new Set([...cikCandidates.values()].flat().map((c) => c.cik)) });
    built = buildTechnoGroups(qa.ds, { classification, cikCandidates });
    if (built.status !== 'BUILT') die(`GROUPS_NOT_BUILT ${built.reason || ''}`, 3);
    log(`groups built: ${built.groups.size}`);
  }
  const th = kind === 'swing' || kind === 'order' || kind === 'cash' ? rsThresholds(qa.ds) : null;
  // QQQ nur für die Marktlage (split-bereinigter Schluss, Tiingo); der Stand steht als Hash im Ergebnis
  const qqqRaw = kind === 'cash' || kind === 'lab' || kind === 'labcheck' ? fs.readFileSync(path.join(ROOT, 'quant/data/market/multi-asset/series/QQQ.json'), 'utf8') : null;
  const qqq = qqqRaw ? JSON.parse(qqqRaw).points.map(([date, close]) => ({ date, close })) : null;
  if (qqqRaw) result.qqqSha256 = sha(qqqRaw);
  let lab = null;
  if (kind === 'lab' || kind === 'labcheck') {
    const cikOf = new Map(qa.ds.securities.map((s) => [s.id, secPit[s.id.split('#')[0]]?.cik]).filter(([, c]) => c));
    const e = process.env.SEC_USER_AGENT ? await loadEarningsDates(cikOf.values(), { from: L.WINDOW.from, userAgent: process.env.SEC_USER_AGENT, file: process.env.LAB_EARNINGS_CACHE || null, log, deadlineMs: 60 * 60e3 }) : null;
    const earnings = e && e.dates.size ? new Map([...cikOf].map(([id, c]) => [id, e.dates.get(cikKey(c))]).filter(([, d]) => d)) : null;
    result.lab = { version: LAB_VERSION, securities: qa.ds.securities.length, withCik: cikOf.size, withEarningsDates: earnings?.size ?? 0, earningsFailed: e?.failed ?? null, earningsIncomplete: e?.incomplete ?? null };
    log(`universe with earnings dates: ${result.lab.withEarningsDates} of ${cikOf.size}`);
    const rate = JSON.parse(fs.readFileSync(path.join(ROOT, 'quant/data/market/multi-asset/series/US_EFFR.json'), 'utf8')).points.map((p) => [p[0], p[1]]);
    lab = labContext(qa.ds, { qqq, rate, built, earnings }); log('universe lab context ready');
  }
  if (kind === 'labcheck') result.spy = spyMetrics(qa.ds);
  const outOfTime = () => Date.now() - t0 > 200 * 60e3;
  for (const key of methods) result.methods[key] = kind === 'labcheck' ? compareLabCheck(qa.ds, key, lab, { log, outOfTime }) : kind === 'lab' ? compareLab(qa.ds, key, lab, { built, log, outOfTime }) : kind === 'cash' ? compareCash(qa.ds, key, { qqq, built, th, log, outOfTime }) : kind === 'order' ? compareOrder(qa.ds, key, { built, th, log }) : kind === 'swing' ? compareSwing(qa.ds, key, { built, th, log }) : kind === 'kk' ? compareKk(qa.ds, { log }) : kind === 'top1000' ? compareTop1000(qa.ds, key, { log }) : kind === 'techno' ? compareTechno(qa.ds, key, { built, log }) : kind === 'engine' ? compareEngine(qa.ds, key, { built, log }) : diagnoseMethod(qa.ds, key, { log });
  result.receipt = { version: ST_DIAGNOSE_VERSION, kind, snapshotId, datasetSha256, datasetVerified: v.datasetVerified, codeVersionChanged: !!v.codeVersionChanged, methods, runId: process.env.GITHUB_RUN_ID || 'local', commit: process.env.GITHUB_SHA || null };
  result.receipt.resultSha256 = sha(result.methods);
  fs.mkdirSync(OUT, { recursive: true });
  const plain = Buffer.from(JSON.stringify(result));
  fs.writeFileSync(path.join(OUT, 'st-hist-top5.sealed.owner.json'), L.encryptForOwner(fs.readFileSync(path.join(ROOT, 'scripts/supertrader/validation/results-public-key.pem'), 'utf8'), plain));
  fs.writeFileSync(path.join(OUT, 'st-hist-top5.sealed.reviewer.json'), L.encryptForOwner(reviewerPem, plain));
  fs.writeFileSync(path.join(OUT, 'st-hist-top5.public.json'), JSON.stringify(publicPart(result), null, 1) + '\n');
  log('done');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(String(e?.stack || e)); process.exit(1); });
