// Methoden-Labor: schnelle Abrechnung gegen die Referenz-Engines, neue Stellschrauben, Auswahl nur auf H1. Synthetisch, kein Netz.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../source-faithful/research/method-lab.mjs';
import * as D from '../source-faithful/research/run-st-diagnose.mjs';
import { buildShortPlan, runShortLab, labShort } from '../source-faithful/research/short-lab.mjs';
import { runParabolicShort, PS_VARIANTS } from '../source-faithful/research/kk-ep-parabolic.mjs';
import { loadEarningsDates } from '../source-faithful/research/earnings-dates.mjs';
import { runResearchLifecycle, prepareAll, PLATFORM_RESEARCH_PORTFOLIO_POLICY } from '../source-faithful/research/lifecycle-engine.mjs';
import { buildSetupIndex, runMinerviniLifecycle, EQUITY_RESEARCH_PORTFOLIO_POLICY } from '../source-faithful/research/minervini-execution.mjs';
import { computeDiagnosticMetrics } from '../source-faithful/runner/metrics.mjs';
import { runTurtle, PARAMS } from '../source-faithful/methods/turtle.mjs';

const CAL = (() => { const out = []; for (let t = Date.UTC(2014, 0, 2); t <= Date.UTC(2018, 11, 31); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); } return out; })();
const WIN = Object.freeze({ from: '2016-01-04', to: '2018-06-29' }), LOW = { slippageBps: 3, commissionBps: 1 };
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
function walk(seed, drift, noise, gaps) {
  const r = rng(seed); let c = 20;
  return CAL.map((date, i) => {
    const jump = gaps && r() < 0.008 ? 1 + 0.13 * r() + 0.05 : 1, o = c * jump * (1 + 0.004 * (r() - 0.5)); c = o * (1 + drift + noise * (r() - 0.5) + 0.004 * Math.sin(i / 9)); if (c < 6) c = 6 + r();
    const v = 1e6 * (0.6 + r()) * (jump > 1 ? 5 : 1);
    return { date, open: o, high: Math.max(o, c) * (1 + 0.01 * r()), low: Math.min(o, c) * (1 - 0.01 * r()), close: c, volume: v, rawClose: c, rawVolume: v, splitAdj: 1, dividend: i % 63 === 5 && seed % 3 === 0 ? 0.1 : 0 };
  });
}
const DS = (() => {
  const securities = Array.from({ length: 60 }, (_, k) => ({ id: `T${String(k).padStart(2, '0')}`, bars: walk(7 + k * 13, 0.00025 * (k % 9), 0.02 + 0.006 * (k % 5), k % 2 === 0), terminal: null, fund: { eps: [], rev: [] } }));
  // ein Delisting, eine Kurslücke ohne Meldung, ein fehlender Eröffnungskurs
  const cut = CAL.indexOf('2017-03-15'); securities[3].bars = securities[3].bars.slice(0, cut + 1); securities[3].terminal = { date: CAL[cut], cause: 'LISTING_INACTIVE', distress: false, delistClass: null };
  securities[4].bars = securities[4].bars.slice(0, cut); securities[5].bars = securities[5].bars.map((b, i) => (i % 97 === 0 ? { ...b, open: null } : b));
  const bench = walk(99, 0.0003, 0.015, false);
  return { calendar: CAL, securities, benchmark: bench, spyTR: bench.map((b) => ({ date: b.date, value: b.close })) };
})();
const QQQ = walk(5, 0.0004, 0.02, false).map((b) => ({ date: b.date, close: b.close }));
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} gegen ${b}`);
const key = (t) => `${t.id}|${t.entryDate}|${t.exitDate}`;

test('LAB-1: gleiche Trades und gleiche Kurve wie die Referenz-Engine, je Methode und Kaufreihenfolge', () => {
  let total = 0;
  for (const k of ['DARVAS', 'KK_BREAKOUT', 'KK_EP', 'KK_PARABOLIC_LONG', 'POCKET_PIVOT', 'BUYABLE_GAP_UP', 'WEINSTEIN_INVESTOR', 'WEINSTEIN_TRADER', 'HOLY_GRAIL_W_RAS97', 'ONEIL_CANSLIM', 'KELL_CYCLE', 'LUK_PULLBACK', 'LEADER_PULLBACK', 'LEADER_MIX']) {
    const m = D.labMethodOf(DS, k, { window: WIN }), plan = M.buildPlan(DS, m, WIN), prep0 = prepareAll(DS, m.adapter, m.config);
    for (const order of [0, 2]) {
      const d = D.reorderedDataset(DS, order), prepared = order ? new Map([...prep0].map(([id, x]) => [`o${order}~${id}`, x])) : prep0;
      const policy = { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...LOW, ...(m.maxOpen ? { maxOpenPositions: m.maxOpen } : {}) };
      const ref = runResearchLifecycle(d, { adapter: m.adapter, config: m.config, policy, prepared, from: WIN.from, to: WIN.to }), lab = M.runLab(plan, m, {}, { order, details: true });
      const a = ref.trades.filter((t) => t.status === 'CLOSED').map((t) => key({ ...t, id: t.id.replace(/^o\d+~/, '') })).sort(), b = lab.tradeList.map(key).sort();
      assert.deepEqual(b, a, `${k} ${order}`); total += a.length; assert.equal(lab.reconciliation, true, k);
      ref.curve.forEach((p, t) => near(lab.curve[t], p.equity, 1e-4, `${k} ${p.date}`));
      const x = computeDiagnosticMetrics({ curve: ref.curve, trades: [], ledger: [], costs: 0, initialCapital: 100000 });
      near(lab.cagr, x.cagr, 1e-9, 'CAGR'); near(Math.abs(lab.maxDrawdown), Math.abs(x.maxDrawdown), 1e-9, 'Rückgang'); near(lab.sharpe, x.sharpe, 1e-3, 'Sharpe');
      for (const [y, v] of Object.entries(x.annualReturns)) near(lab.annual[y], v, 1e-9, y);
    }
  }
  assert.ok(total > 1000, `genug Trades verglichen: ${total}`);
});

test('LAB-2: Minervini stimmt mit seiner eigenen Engine überein; Turtle hält die Stufen und ähnelt der Turtle-Engine', () => {
  for (const [k, strategy] of [['MINERVINI_SEPA', 'SEPA'], ['MINERVINI_POWER_PLAY', 'POWER_PLAY']]) {
    const m = D.labMethodOf(DS, k, { window: WIN }), lab = M.runLab(M.buildPlan(DS, m, WIN), m, {}, { details: true });
    const ref = runMinerviniLifecycle(DS, { strategy, setupIndex: buildSetupIndex(DS, strategy, { from: WIN.from }), config: { ...m.config }, policy: { ...EQUITY_RESEARCH_PORTFOLIO_POLICY, ...LOW }, from: WIN.from, to: WIN.to });
    assert.deepEqual(lab.tradeList.map(key).sort(), ref.trades.filter((t) => t.status === 'CLOSED').map(key).sort(), k);
    ref.curve.forEach((p, t) => near(lab.curve[t], p.equity, 1e-4, `${k} ${p.date}`));
  }
  // ohne Kapitalgrenze (kleine Einheiten) kauft das Modell dieselben Titel an denselben Tagen wie runTurtle
  const m = D.labMethodOf(DS, 'TURTLE_S2', { window: WIN }), one = { ...DS, securities: [DS.securities[8]] }, lab = M.runLab(M.buildPlan(one, m, WIN), m, {}, { details: true });
  const ref = runTurtle(one, { system: 'S2', from: WIN.from, to: WIN.to, ...LOW, entryBarOrder: 'OPTIMISTIC_CERTAIN_RULE', P: { ...PARAMS, unitRiskFraction: 0.0025 } });
  assert.ok(ref.positionTrades.length > 2); const days = new Set(ref.positionTrades.map((t) => t.entryDate)), hit = lab.tradeList.filter((t) => days.has(t.entryDate)).length;
  assert.ok(hit >= 0.7 * ref.positionTrades.length, `${hit} von ${ref.positionTrades.length}`); assert.ok(lab.adds > 0);
});

const flat = (n, f) => CAL.slice(0, n).map((date, i) => { const c = f(i); return { date, open: c, high: c * 1.001, low: c * 0.999, close: c, volume: 1e6, rawClose: c, rawVolume: 1e6, splitAdj: 1 }; });
const oneSignal = (bars, at, stop = null) => { const ds = { calendar: CAL.slice(0, bars.length), securities: [{ id: 'A', bars, terminal: null }] }; const m = { key: 'X', config: { intrabarOrder: 'OPTIMISTIC', sizing: { mode: 'WEIGHT', weight: 0.2 } }, prepare: () => ({}), signals: () => [{ i: at, j: at, t: at, close: true, fill: bars[at].close, basis: 'CLOSE', stop, sameBar: null, setup: {} }], onClose() {} }; return [M.buildPlan(ds, m, { from: CAL[0], to: CAL[bars.length - 1] }), m, ds]; };
const levers = (extra = {}) => M.makeLevers({ qqq: QQQ, spy: DS.benchmark, dates: CAL, breadth: null, earnings: null, ...extra }).levers;

test('LAB-3: Nachkaufen 50/30/20 erst nach +3 % und +6 %, zum nächsten Eröffnungskurs; Verkaufsplan in drei Teilen', () => {
  const up = flat(200, (i) => (i < 60 ? 100 : Math.min(160, 100 + (i - 60)))), [plan, m] = oneSignal(up, 50), L = levers();
  const half = M.runLab(plan, m, L.build.PYR_503020, { details: true }), full = M.runLab(plan, m, {}, { details: true });
  assert.equal(half.open, 1); assert.ok(half.curve[62] - 1e5 < 0.6 * (full.curve[62] - 1e5), 'erst halbe Position'); assert.ok(half.curve.at(-1) < full.curve.at(-1)); assert.ok(half.reconciliation);
  const never = flat(200, () => 100), [p2, m2] = oneSignal(never, 50); assert.equal(M.runLab(p2, m2, L.build.PYR_503020).exposure < 0.11 * 150 / 200 * 1.01, true, 'ohne Gewinn kein Nachkauf');
  const arc = flat(400, (i) => (i < 260 ? 100 + Math.max(0, i - 220) : 139 - (i - 259) * 0.5)), [p3, m3] = oneSignal(arc, 215), r = M.runLab(p3, m3, L.exit.PLAN_503020, { details: true });
  assert.equal(r.tradeList.length, 1); assert.equal(r.tradeList[0].reason, 'PLAN_SMA50'); assert.ok(r.reconciliation);
});

test('LAB-4: Ausstieg vor Zahlen ist vor dem Meldetag draußen, mit Gewinnpuffer bleibt die Position; keine Käufe kurz davor', () => {
  const bars = flat(120, (i) => (i < 80 ? 100 : 70)), dates = new Map([['A', [CAL[80]]]]), L = levers({ earnings: dates }), [plan, m] = oneSignal(bars, 60);
  const out = M.runLab(plan, m, L.earnings.OUT_BEFORE, { details: true }); assert.equal(out.tradeList[0].exitDate, CAL[79]); assert.equal(out.tradeList[0].reason, 'BEFORE_EARNINGS'); assert.ok(out.curve.at(-1) > 99900);
  const rise = flat(120, (i) => (i < 60 ? 100 : 100 + (i - 60) * 2)), [p2, m2] = oneSignal(rise, 55); assert.equal(M.runLab(p2, m2, L.earnings.OUT_NO_BUFFER, { details: true }).tradeList.length, 0, 'Puffer über 10 %');
  const [p3, m3] = oneSignal(bars, 74); assert.equal(M.runLab(p3, m3, L.earnings.NO_BUY_10).trades, 0); const [p4, m4] = oneSignal(bars, 60); assert.equal(M.runLab(p4, m4, L.earnings.NO_BUY_10).trades, 1);
});

test('LAB-5: Marktlage kausal, gestufter Wiedereinstieg, Zins nur auf Bargeld', () => {
  for (const f of [M.stagedStates, M.followThroughStates]) { const src = f === M.stagedStates ? QQQ : DS.benchmark, all = f(src), part = f(src.slice(0, 700)); for (const [d, s] of part) assert.deepEqual(all.get(d), s); assert.ok([...all.values()].some((s) => s.exit) && [...all.values()].some((s) => s.buy)); }
  const q = flat(300, (i) => (i < 200 ? 100 + i : i < 240 ? 300 - (i - 200) * 3 : 180 + (i - 240) * 0.5)), st = M.stagedStates(q); assert.equal(st.get(CAL[230]).exit, true); assert.ok([...st.values()].some((s) => s.buy && s.scale === 0.4));
  const int = M.dailyInterest(CAL.slice(0, 11), [[CAL[0], 3.6]]); near(int.get(CAL[1]), 0.036 / 360, 1e-12, 'ein Tag'); assert.equal(int.has(CAL[0]), false);
  const idle = flat(300, () => 100), [plan, m] = oneSignal(idle, 298), r = M.runLab(plan, m, { interest: M.dailyInterest(CAL.slice(0, 300), [[CAL[0], 3.6]]) }); assert.ok(r.cagr > 0.03 && r.cagr < 0.04 && r.reconciliation);
});

test('LAB-6: alle Stellschrauben rechnen mit Kassenabgleich; Auswahl nutzt H2 nie', () => {
  const ctx = D.labContext(DS, { qqq: QQQ, rate: [['2014-01-02', 1]], window: WIN, earnings: new Map(DS.securities.map((s, k) => [s.id, CAL.filter((_, i) => i % 63 === k % 63)])) });
  const ids = Object.values(ctx.levers).flatMap((m) => Object.keys(m)); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length >= 50, `${ids.length} Stellschrauben`);
  for (const k of ['POCKET_PIVOT', 'KELL_CYCLE', 'TURTLE_S1']) {
    const r = D.compareLab(DS, k, ctx, { window: WIN, orders: 2, rounds: 1 }); assert.equal(Object.keys(r.levers).length, ids.length);
    for (const [id, x] of [...Object.entries(r.levers), ...Object.entries(r.controls)]) assert.equal(x.reconciliation, true, `${k} ${id}`);
    assert.doesNotMatch(JSON.stringify(D.publicPart({ receipt: {}, methods: { [k]: r } })), /cagr|drawdown|hitRate/i);
  }
  // Kurse nach dem Trennungstag verändert: dieselbe Wahl, dieselben H1-Werte, andere H2-Werte
  const split = '2017-04-28', later = { ...DS, securities: DS.securities.map((s, k) => ({ ...s, bars: s.bars.map((b, i) => { const n = CAL.indexOf(b.date) - CAL.indexOf(split); if (n <= 1) return b; const f = (1 + (k % 2 ? 0.0015 : -0.001)) ** n, g = (v) => (v === null ? null : v * f); return { ...b, open: g(b.open), high: g(b.high), low: g(b.low), close: g(b.close), rawClose: g(b.rawClose) }; }) })) };
  const pickOf = (d) => { const m = D.labMethodOf(d, 'POCKET_PIVOT', { window: WIN }); return M.labMethod(M.buildPlan(d, m, WIN), m, { levers: { exit: ctx.levers.exit, size: ctx.levers.size }, controls: {} }, { orders: 4, rounds: 2, minShare: 0.5, split }); };
  const a = pickOf(DS), b = pickOf(later); assert.ok(a.search.length > 0); assert.deepEqual(b.search.map((x) => [x.lever, x.h1]), a.search.map((x) => [x.lever, x.h1])); assert.notEqual(a.base.h2, b.base.h2);
});

test('LAB-7: Meldetage nur aus 8-K Item 2.02, ältere Seiten im Fenster, Lücken bleiben ohne Termine', async () => {
  const page = { form: ['8-K', '10-Q', '8-K'], items: ['2.02,9.01', '', '5.02'], filingDate: ['2018-05-02', '2018-05-03', '2018-06-01'] }, seen = [];
  const fetchImpl = async (u, o) => { seen.push([u, o.headers['User-Agent']]); return u.includes('CIK0000000001.json') ? { ok: true, json: async () => ({ filings: { recent: page, files: [{ name: 'old.json', filingFrom: '2015-01-01', filingTo: '2018-04-01' }] } }) } : u.endsWith('old.json') ? { ok: true, json: async () => ({ form: ['8-K'], items: ['2.02'], filingDate: ['2017-02-01'] }) } : { ok: false, status: 404 }; };
  const r = await loadEarningsDates(['1', '2'], { from: '2016-01-04', userAgent: 'test', fetchImpl, perSecond: 1000 });
  assert.deepEqual(r.dates.get('0000000001'), ['2017-02-01', '2018-05-02']); assert.equal(r.dates.size, 1); assert.equal(r.failed, 1); assert.ok(seen.every(([, ua]) => ua === 'test'));
});

test('LAB-8: Leerverkauf gleich der Referenz-Abrechnung je Variante; alle Stellschrauben mit Kassenabgleich', () => {
  const spike = { ...DS, securities: Array.from({ length: 40 }, (_, k) => ({ id: `S${String(k).padStart(2, '0')}`, terminal: k === 2 ? { date: '2017-09-15' } : null, bars: walk(900 + k * 7, 0.0002, 0.03, false).map((b, i) => { const f = 1 + 2.5 * Math.max(0, 1 - Math.abs((i % 160) - 80) / 12), v = 4e7; return { ...b, open: b.open * f, high: b.high * f, low: b.low * f, close: b.close * f * (i % 160 === 81 ? 0.9 : 1), rawClose: b.close * f, volume: v, rawVolume: v }; }) })) };
  for (const s of spike.securities) for (const b of s.bars) { b.high = Math.max(b.high, b.open, b.close); b.low = Math.min(b.low, b.open, b.close); }
  const plan = buildShortPlan(spike, WIN); let n = 0;
  for (const v of PS_VARIANTS) {
    const ref = runParabolicShort(spike, { cfg: v.config, from: WIN.from, to: WIN.to }), lab = runShortLab(plan, { cfg: v.config }, { details: true }); n += ref.trades.length;
    assert.deepEqual(lab.tradeList.map(key).sort(), ref.trades.filter((t) => t.status === 'CLOSED').map(key).sort(), v.id); ref.curve.forEach((p, t) => near(lab.curve[t], p.equity, 1e-4, `${v.id} ${p.date}`)); assert.ok(lab.reconciliation);
  }
  assert.ok(n > 50, `${n} Trades`);
  const ctx = D.labContext(DS, { qqq: QQQ, window: WIN, earnings: new Map([['S01', ['2017-01-03']]]) }), r = labShort(plan, ctx.short, { orders: 2, rounds: 2 });
  for (const [id, x] of [...Object.entries(r.levers), ...Object.entries(r.controls)]) assert.equal(x.reconciliation, true, id); assert.ok(r.controls.BORROW_0.cagr >= r.controls.BORROW_100.cagr);
});

test('LAB-9: Härtetest einer Kette: Kosten senken das Ergebnis, Zufallsketten sind reproduzierbar, unbekannte Stellschraube bricht ab', () => {
  const ctx = D.labContext(DS, { qqq: QQQ, window: WIN }), m = D.labMethodOf(DS, 'POCKET_PIVOT', { window: WIN }), plan = M.buildPlan(DS, m, WIN), o = { orders: 3, random: 5, randomOrders: 1 };
  const a = M.checkChain(plan, m, ctx, ['exit:SMA50', 'size:EW10'], o); assert.deepEqual(M.checkChain(plan, m, ctx, ['exit:SMA50', 'size:EW10'], o).random, a.random);
  assert.ok(a.costs5.cagr < a.final.cagr); assert.ok(a.withoutTop10.cagr < a.final.cagr); assert.equal(a.random.n, 5); assert.ok(a.random.draws.every((d) => d.chain.length === 2)); assert.ok(a.final.reconciliation);
  assert.throws(() => M.checkChain(plan, m, ctx, ['exit:NIX'], o), /CHAIN_LEVER_MISSING/);
});
test('LAB-10: Härtetest-Tabelle: jede Kette nennt bekannte Methoden und Stellschrauben, Leerverkauf und SPY-Vergleich laufen', () => {
  const ctx = D.labContext(DS, { qqq: QQQ, window: WIN }), opts = { orders: 2, random: 2, randomOrders: 1 };
  assert.deepEqual([...new Set(Object.keys(D.LAB_FINALS).map((k) => k.split('__')[0]))].sort(), [...D.LAB_METHODS].sort(), 'jede Labormethode hat eine Endkette');
  for (const [name, chain] of Object.entries(D.LAB_FINALS)) {
    const key = name.split('__')[0], L = key === 'KK_PARABOLIC_SHORT' ? ctx.short.levers : ctx.levers; assert.ok(D.LAB_METHODS.includes(key), name);
    const cats = chain.map((c) => c.split(':')[0]); assert.equal(new Set(cats).size, cats.length, `${name}: je Kategorie höchstens eine Stellschraube`); for (const c of chain) { const [cat, id] = c.split(':'); assert.ok(L[cat]?.[id] || id === 'TOP_THEMES' || id === 'GROUP' || id === 'LEADER' || cat === 'earnings', `${name} ${c}`); }
  }
  for (const k of ['KK_EP', 'ONEIL_CANSLIM__2', 'TURTLE_S2', 'MINERVINI_POWER_PLAY']) { const r = D.compareLabCheck(DS, k, ctx, { window: WIN, opts }); assert.equal(r.perOrder.length, 2, k); assert.equal(r.random.n, 2, k); assert.ok(r.final.reconciliation && r.costs5.reconciliation, k); }
  const s = D.compareLabCheck(DS, 'KK_PARABOLIC_SHORT', ctx, { window: WIN, chain: ['rise:RISE_30', 'target:HOLD_5'], opts }); assert.ok(s.final.trades > 0); assert.ok(s.costs5.cagr < s.final.cagr); assert.ok(s.final.reconciliation);
  const a = D.spyMetrics(DS, { window: WIN }), r = DS.spyTR.filter((x) => x.date >= WIN.from && x.date <= WIN.to), y = (Date.parse(r.at(-1).date) - Date.parse(r[0].date)) / (365.25 * 864e5); near(a.cagr, (r.at(-1).value / r[0].value) ** (1 / y) - 1, 1e-12, 'SPY');
  const pub = JSON.stringify(D.publicPart({ receipt: {}, methods: { X: s } })); assert.ok(!/cagr|h2|drawdown/i.test(pub));
});
