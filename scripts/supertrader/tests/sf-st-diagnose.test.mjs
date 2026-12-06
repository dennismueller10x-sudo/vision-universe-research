// Supertrader Diagnose (Wasserfall REF -> günstige Kosten -> Intrabar -> Auswahl -> TraderFox-Rechnung).
// Synthetische Reihen, kein Netz, keine Anbieterdaten.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../source-faithful/research/run-st-diagnose.mjs';
import { securityFromSegment } from '../source-faithful/runner/snapshot-input.mjs';
import { SF5_LIFECYCLES } from '../source-faithful/research/sf5-lifecycles.mjs';
import { prepareAll } from '../source-faithful/research/lifecycle-engine.mjs';

const WIN = Object.freeze({ warmupFrom: '2015-01-01', from: '2016-01-04', to: '2017-06-30' });
const CAL = (() => { const out = []; for (let t = Date.UTC(2014, 5, 2); t <= Date.UTC(2017, 11, 29); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); } return out; })();
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
function bars(seed, drift, vol = 2e6, until = null) {
  const r = rng(seed), out = []; let c = 20;
  for (const d of CAL) { if (until && d > until) break; const o = c; c = c * (1 + drift + 0.04 * (r() - 0.5)); out.push({ date: d, open: o, high: Math.max(o, c) * 1.012, low: Math.min(o, c) * 0.988, close: Number(c.toFixed(4)), volume: vol * (1 + r()), adjClose: null, dividend: 0, splitFactor: 1 }); }
  return out;
}
const sec = (id, seed, drift, vol, endCause = 'ACTIVE', until = null) => securityFromSegment({ id, raw: bars(seed, drift, vol, until), endCause, delisted: endCause === 'LISTING_INACTIVE', survivor: endCause === 'ACTIVE' });
const ds = () => ({
  calendar: CAL.filter((d) => d >= WIN.from && d <= WIN.to),
  securities: [
    sec('tiingo:NYSE:AAA:2010-01-04', 3, 0.0015, 3e6), sec('tiingo:NYSE:BBB:2010-01-04', 5, 0.0008, 2e6), sec('tiingo:NASDAQ:CCC:2010-01-04', 9, 0.002, 1e6),
    sec('tiingo:NASDAQ:DDD:2010-01-04', 11, 0.0012, 4e6), sec('tiingo:NYSE:EEE:2010-01-04', 13, -0.002, 2e6, 'LISTING_INACTIVE', '2016-09-30'),
  ],
  spyTR: CAL.map((date, i) => ({ date, value: 100 * 1.0003 ** i })), benchmark: CAL.map((date) => ({ date, open: 1, high: 1, low: 1, close: 1, volume: 1, splitAdj: 1 })),
});

test('DIAG-1: Überlebende ohne Endereignis; heutige Umsatzspitze mit Wissen vom Fensterende', () => {
  const d = ds();
  assert.equal(D.survivorsOnly(d).securities.length, 4);
  const top = D.topByDollarVolumeAtEnd(D.survivorsOnly(d), { to: WIN.to, count: 2 });
  assert.equal(top.securities.length, 2);
  assert.ok(top.securities.every((s) => !s.terminal));
});

test('DIAG-2: die Auswahl nach Stärke gibt je Tag höchstens topK Signale weiter und ändert die Setups nicht', () => {
  const d = ds(), lc = SF5_LIFECYCLES.find((x) => x.key === 'DARVAS'), cfg = lc.variants.find((v) => v.id === 'REF').config;
  const prep = prepareAll(d, lc.adapter, cfg), wrapped = D.rankedAdapter(lc.adapter, d, cfg, prep, { topK: 1 });
  const perDay = new Map();
  for (const s of d.securities) { const ctx = prep.get(s.id); if (!ctx) continue; for (let i = 0; i < s.bars.length; i++) { const a = lc.adapter.signalAt(ctx, i, cfg), b = wrapped.signalAt(ctx, i, cfg); if (b) { assert.deepEqual(b, a); perDay.set(s.bars[i].date, (perDay.get(s.bars[i].date) || 0) + 1); } } }
  for (const n of perDay.values()) assert.ok(n <= 1);
});

test('DIAG-3: Wasserfall je Methode mit allen Schritten, Kassenabgleich bestanden, deterministisch', () => {
  for (const key of D.DIAG_METHODS) {
    const a = D.diagnoseMethod(ds(), key, { window: WIN });
    assert.deepEqual(Object.keys(a.steps), [...D.STEPS], key);
    for (const [s, x] of Object.entries(a.steps)) {
      assert.ok('cagr' in x && 'turnoverPerYear' in x && 'costsPerYearOfEquity' in x, `${key} ${s}`);
      if (x.reconciliation !== undefined && x.reconciliation !== null) assert.equal(x.reconciliation, true, `${key} ${s}`);
    }
    assert.ok(a.steps.T3_COST_ZERO.costsPaid === 0 || a.steps.T3_COST_ZERO.trades === 0, key);
    assert.ok(typeof a.steps.T4_BEST_VARIANT.chosenVariant === 'string' && a.steps.T4_BEST_VARIANT.tried >= 2, key);
    assert.equal(JSON.stringify(D.diagnoseMethod(ds(), key, { window: WIN })), JSON.stringify(a), key);
  }
});

test('DIAG-4: öffentlicher Teil ohne Renditezahl; Workflow kennt den Modus nur mit Prüfschlüssel', () => {
  const m = { DARVAS: D.diagnoseMethod(ds(), 'DARVAS', { window: WIN }) };
  const pub = JSON.stringify(D.publicPart({ methods: m, receipt: { version: D.ST_DIAGNOSE_VERSION } }));
  for (const f of ['totalReturn', 'cagr', 'maxDrawdown', 'hitRate', 'spyDistance', 'annualReturns']) assert.ok(!pub.includes(`"${f}"`), f);
  const w = fs.readFileSync(new URL('../../../.github/workflows/supertrader-st-hist-top5.yml', import.meta.url), 'utf8');
  assert.match(w, /diagnose/);
  assert.match(w, /DIAGNOSE_NEEDS_REVIEWER_KEY/);
});

test('DIAG-5: TraderFox-Vergleich je Methode: dieselben Regeln auf alle Titel und auf die heute größten, ohne Auswahl nach Stärke', () => {
  for (const key of D.TOP1000_METHODS) {
    const a = D.compareTop1000(ds(), key, { window: WIN });
    assert.ok('cagr' in a.honest && 'cagr' in a.top1000, key);
    assert.ok(a.population.top1000Now <= a.population.all, key);
  }
  const pub = JSON.stringify(D.publicPart({ methods: { DARVAS: D.compareTop1000(ds(), 'DARVAS', { window: WIN }) }, receipt: {} }));
  for (const f of ['cagr', 'totalReturn', 'maxDrawdown']) assert.ok(!pub.includes(`"${f}"`), f);
});

test('DIAG-6: techno-fundamentale Auswahl: fail closed ohne Daten, erfüllt mit Branchenführer, steigender Gruppe und Gewinnwachstum', async () => {
  const { buildGroupStrength } = await import('../source-faithful/research/industry-strength.mjs');
  const d = ds();
  const built = buildGroupStrength(d, { groupOf: () => 'G1' }, { minMembers: 2 });
  assert.equal(built.status, 'BUILT');
  const s = d.securities.find((x) => x.id.includes(':CCC:'));
  const date = '2017-03-01';
  const none = D.technoCheck(s, date, built, ['EARNINGS']);
  assert.equal(none.pass, false);
  assert.ok(none.failed[0].startsWith('EARNINGS_'));
  s.fund = { eps: [['2015-12-31', 1, '2016-02-01', 0], ['2016-03-31', 1, '2016-05-01', 0], ['2016-06-30', 1, '2016-08-01', 0], ['2016-09-30', 1, '2016-11-01', 0], ['2016-12-31', 1.5, '2017-02-01', 0]], rev: [['2015-12-31', 10, '2016-02-01', 0], ['2016-03-31', 10, '2016-05-01', 0], ['2016-06-30', 10, '2016-08-01', 0], ['2016-09-30', 10, '2016-11-01', 0], ['2016-12-31', 13, '2017-02-01', 0]] };
  assert.equal(D.technoCheck(s, date, built, ['EARNINGS']).pass, true);
  const lead = D.technoCheck(s, date, built, ['LEADER', 'GROUP']);
  assert.ok(Array.isArray(lead.failed));
  for (const key of D.TECHNO_METHODS) assert.ok(D.TECHNO_RULES[key].rules.length >= 1, key);
  const r = D.compareTechno(ds(), 'DARVAS', { built, window: WIN });
  assert.ok(r.after.trades <= r.before.trades);
  assert.ok(r.after.filter && Number.isFinite(r.after.filter.checked ?? 0));
});

test('DIAG-7: der zwischengespeicherte Branchenrang rechnet wie industryLeadership', async () => {
  const { buildGroupStrength } = await import('../source-faithful/research/industry-strength.mjs');
  const { industryLeadership } = await import('../source-faithful/research/context-evidence.mjs');
  const d = ds();
  const built = buildGroupStrength(d, { groupOf: () => 'G1' }, { minMembers: 2 });
  const f = D.cachedLeadership(built);
  for (const date of ['2016-06-01', '2017-01-03', '2017-06-01']) for (const s of d.securities) {
    const a = industryLeadership(built, s.id, date), b = f(s.id, date);
    assert.equal(b.status, a.status === 'UNKNOWN_MEMBERSHIP' ? 'UNKNOWN_MEMBERSHIP' : a.status, `${s.id} ${date}`);
    if (a.status === 'EVIDENCE_ONLY') { assert.equal(b.rank, a.rank); assert.equal(b.percentileInGroup, a.percentileInGroup); }
  }
});

test('DIAG-8: der schlanke Gruppentrend liefert dieselbe 30-Wochen-Lage wie groupEvidence', async () => {
  const { buildGroupStrength, groupEvidence } = await import('../source-faithful/research/industry-strength.mjs');
  const { isoWeekKey } = await import('../engine/indicators.mjs');
  const d = ds();
  const built = buildGroupStrength(d, { groupOf: () => 'G1' }, { minMembers: 2 });
  for (const date of ['2016-03-01', '2016-11-15', '2017-05-02']) {
    const a = groupEvidence(built, 'G1', isoWeekKey(date)), b = D.groupTrendCached(built, 'G1', isoWeekKey(date));
    assert.equal(b.maRelation?.label ?? null, a.maRelation?.label ?? null, date);
  }
});

test('DIAG-9: Engine-Stufe je Verlust-Methode (Auswahl, Marktlage, Größe laut Quelle) und Turtle mit Korrelationsgrenzen', async () => {
  const { buildGroupStrength } = await import('../source-faithful/research/industry-strength.mjs');
  const d = ds();
  d.benchmark = CAL.map((date, i) => ({ date, open: 100 + i * 0.1, high: 100 + i * 0.1, low: 100 + i * 0.1, close: 100 + i * 0.1, volume: 1, splitAdj: 1 }));
  const built = buildGroupStrength(d, { groupOf: () => 'G1' }, { minMembers: 2 });
  assert.ok(D.marketDates(d.benchmark, 'SPY_ABOVE_RISING_SMA200').size > 0);
  for (const key of Object.keys(D.ENGINE_SPECS)) {
    const r = D.compareEngine(d, key, { built, window: WIN });
    assert.ok(r.steps.E0_BASE && r.steps.E2_MARKET, key);
    assert.ok(r.steps.E2_MARKET.trades <= r.steps.E0_BASE.trades, key);
  }
  const t = D.compareEngine(d, 'TURTLE_S2', { window: WIN });
  assert.ok('E1_CORRELATION_LIMITS' in t.steps);
});

test('DIAG-10: Kullamägi-Auswahl P98 rechnet wie momentumRanks des Live-Scanners und filtert nur', async () => {
  const { momentumRanks } = await import('../source-faithful/methods/kullamagi.mjs');
  const { eligibleAtPriorSession } = await import('../source-faithful/common/series.mjs');
  const d = ds();
  for (let k = 0; k < 40; k++) d.securities.push(sec(`tiingo:NYSE:X${k}:2010-01-04`, 100 + k, 0.0004 * (k % 9) - 0.001, 2e6));
  const mt = D.momentumThresholds(d);
  for (const date of ['2016-06-01', '2017-01-03', '2017-06-01']) {
    const pop = d.securities.filter((s) => { const i = s.bars.findIndex((b) => b.date === date); return i >= 0 && eligibleAtPriorSession(s.bars, i + 1); });
    const ranks = new Map(momentumRanks(pop, date).map((r) => [r.id, r.bestPercentile]));
    for (const s of pop) {
      const i = s.bars.findIndex((b) => b.date === date);
      assert.equal(D.momentumPass(s.bars, i, mt), ranks.get(s.id) >= 98, `${s.id} ${date}`);
    }
  }
  const r = D.compareKk(d, { window: WIN, mt });
  assert.deepEqual(Object.keys(r.steps), Object.keys(D.KK_STEPS));
  assert.ok(r.steps.K1_MOMENTUM_P98.trades <= r.steps.K0_REF.trades);
  assert.ok(r.steps.K2_P98_MARKET.trades <= r.steps.K1_MOMENTUM_P98.trades);
});

test('DIAG-11: Kullamägi Episodic Pivot, Parabolic Long und Parabolic Short laufen mit Kassenabgleich bzw. Abrechnung', async () => {
  const P = await import('../source-faithful/research/kk-ep-parabolic.mjs');
  const d = ds();
  // EP-Fall: AAA bekommt ein Gap +15 % mit 6-fachem Volumen
  const a = d.securities[0], j = a.bars.findIndex((b) => b.date >= '2016-08-01');
  const p = a.bars[j - 1].close, f = 1.15;
  for (let k = j; k < a.bars.length; k++) { const b = a.bars[k]; b.open *= f; b.high *= f; b.low *= f; b.close *= f; }
  a.bars[j].open = p * 1.15; a.bars[j].low = p * 1.14; a.bars[j].high = p * 1.22; a.bars[j].close = p * 1.2; a.bars[j].volume *= 6;
  assert.ok(P.epSetupAt(a.bars, j), 'EP erkannt');
  assert.equal(P.epSetupAt(a.bars, j - 1), null);
  // PS-Fall: CCC steigt 4 Tage um je 15 %, dann roter Tag
  const c = d.securities[2], m = c.bars.findIndex((b) => b.date >= '2016-10-03');
  let px = c.bars[m - 1].close;
  for (let k = m; k < m + 5; k++) { px *= 1.15; Object.assign(c.bars[k], { open: px / 1.1, close: px, high: px * 1.01, low: px / 1.12 }); }
  Object.assign(c.bars[m + 5], { open: px * 1.02, high: px * 1.05, low: px * 0.9, close: px * 0.93 });
  const cfg = { ...P.PS_REFERENCE_CONFIG, riseSmall: 0.5 };
  assert.ok(P.psSetupAt(c.bars, m + 5, cfg), 'PS erkannt');
  const ps = P.runParabolicShort(d, { cfg, from: WIN.from, to: WIN.to });
  assert.ok(ps.trades.length >= 1 && ps.curve.length > 0);
  assert.ok(ps.trades.every((t) => t.status !== 'CLOSED' || Number.isFinite(t.pnl)));
  const r = D.compareKk(d, { window: WIN });
  for (const k of ['episodicPivot', 'parabolicLong', 'parabolicShort']) assert.ok(r[k].REF && 'cagr' in r[k].REF, k);
  assert.ok(r.episodicPivot.REF.reconciliation !== false);
});

test('DIAG-12: Minervini SEPA Gewinnbedingung: Filter auf den Setup-Index, Split-Lesart fail closed, Engine unverändert', () => {
  assert.equal(D.TECHNO_RULES.MINERVINI_SEPA.engine, 'MINERVINI');
  assert.deepEqual([...D.TECHNO_RULES.MINERVINI_SEPA.rules], ['EARNINGS']);
  assert.ok(!D.TECHNO_RULES.MINERVINI_POWER_PLAY, 'Power Play braucht keine sichtbaren Fundamentaldaten (MIN-SF-PP-NOFUND)');
  const d = ds(), s = d.securities.find((x) => x.id.includes(':CCC:')), date = '2017-03-01';
  for (const r of D.MINERVINI_EARNINGS_READINGS) assert.equal(D.minerviniEarningsCheck(s, date, r).pass, false, r);
  s.fund = { eps: [['2015-12-31', 1, '2016-02-01', 0], ['2016-12-31', 1.5, '2017-02-01', 0]], rev: [['2015-12-31', 10, '2016-02-01', 0], ['2016-12-31', 12, '2017-02-01', 0]] };
  for (const r of D.MINERVINI_EARNINGS_READINGS) assert.equal(D.minerviniEarningsCheck(s, date, r).pass, true, r);
  // 2:1-Split zwischen den Meldungen: der erstgemeldete Vorjahreswert (1,0) ist in alten Einheiten; RAW liest -25 %, SPLIT +50 %
  const k = s.bars.findIndex((b) => b.date >= '2016-06-01');
  const split = { ...s, bars: s.bars.map((b, i) => ({ ...b, splitAdj: i < k ? 2 : 1 })), fund: { ...s.fund, eps: [['2015-12-31', 1, '2016-02-01', 0], ['2016-12-31', 0.75, '2017-02-01', 0]] } };
  assert.equal(D.minerviniEarningsCheck(split, date, 'RAW').pass, false);
  assert.equal(D.minerviniEarningsCheck(split, date, 'SPLIT').pass, true);
  const noBars = { ...split, bars: split.bars.map((b) => ({ ...b, splitAdj: null })) };
  assert.deepEqual(D.minerviniEarningsCheck(noBars, date, 'SPLIT').failed, ['EARNINGS_EPS_UNDETERMINABLE'], 'nicht bestimmbar = nicht erfüllt');
  // abgeleitetes Q4: SPLIT nicht bestimmbar; SPLIT_Q4 erfüllt ohne Split in 760 Tagen, mit Split nicht
  const q4 = { ...s, fund: { ...s.fund, eps: [['2015-12-31', 1, '2016-02-01', 0], ['2016-12-31', 1.5, '2017-02-01', 1]] } };
  assert.deepEqual(D.minerviniEarningsCheck(q4, date, 'SPLIT').failed, ['EARNINGS_EPS_UNDETERMINABLE']);
  assert.equal(D.minerviniEarningsCheck(q4, date, 'SPLIT_Q4').pass, true);
  assert.equal(D.minerviniEarningsCheck({ ...q4, bars: split.bars }, date, 'SPLIT_Q4').pass, false);
  const r = D.compareTechno(ds(), 'MINERVINI_SEPA', { window: WIN });
  assert.ok(r.after.trades <= r.before.trades && r.afterRaw.trades <= r.before.trades);
  assert.equal(r.after.filter.checked ?? 0, Object.entries(r.after.filter).filter(([x]) => x !== 'checked').reduce((a, [, v]) => a + v, 0));
  for (const x of [r.before, r.after, r.afterRaw, r.afterSplitQ4, r.beforeTop1000, r.afterTop1000, r.afterTop1000SplitQ4]) assert.notEqual(x.reconciliation, false);
  assert.deepEqual(D.publicPart({ receipt: {}, methods: { MINERVINI_SEPA: r } }).methods.MINERVINI_SEPA, { rules: ['EARNINGS'], tradesBefore: r.before.trades, tradesAfter: r.after.trades });
});
