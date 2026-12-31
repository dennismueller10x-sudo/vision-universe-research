// Swing-Leader (O'Neil, Kell, Luk, Leader-Rücksetzer): synthetische Reihen, kein Netz, keine Anbieterdaten.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../source-faithful/research/swing-leaders.mjs';
import * as D from '../source-faithful/research/run-st-diagnose.mjs';
import { runResearchLifecycle } from '../source-faithful/research/lifecycle-engine.mjs';

const CAL = (() => { const out = []; for (let t = Date.UTC(2014, 0, 2); t <= Date.UTC(2017, 11, 29); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); } return out; })();
const WIN = Object.freeze({ from: '2016-01-04', to: '2017-06-30' });
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const mk = (i, o, h, l, c, v = 1e6) => ({ date: CAL[i], open: o, high: h, low: l, close: c, volume: v, rawClose: c, rawVolume: v, splitAdj: 1 });
function walk(seed, drift, noise = 0.03) { const r = rng(seed); let c = 20; return CAL.map((_, i) => { const o = c; c *= 1 + drift + noise * (r() - 0.5) + 0.004 * Math.sin(i / 9); return mk(i, o, Math.max(o, c) * 1.004, Math.min(o, c) * 0.996, c, 1e6 * (0.6 + r())); }); }
const line = (n, f, v) => Array.from({ length: n }, (_, i) => { const c = f(i); return mk(i, c * 0.999, c * 1.005, c * 0.995, c, v); });
const ds = () => ({
  calendar: CAL.filter((d) => d >= WIN.from && d <= WIN.to),
  securities: Array.from({ length: 24 }, (_, k) => ({ id: `T${String(k).padStart(2, '0')}`, bars: walk(7 + k * 13, 0.0002 * (k % 9) + 0.0002), terminal: null, fund: { eps: [['2015-09-30', 1, '2015-11-01', 0], ['2016-09-30', 1.5, '2016-11-01', 0]], rev: [['2015-09-30', 10, '2015-11-01', 0], ['2016-09-30', 12, '2016-11-01', 0]] } })),
  spyTR: CAL.map((date, i) => ({ date, value: 100 * 1.0003 ** i })), benchmark: CAL.map((date, i) => { const c = 100 + i * 0.05 + 4 * Math.sin(i / 25); return { date, open: c, high: c, low: c, close: c, volume: 1, splitAdj: 1 }; }),
});

test('SWING-1: Setups sind kausal (abgeschnittene Reihe liefert dieselben Setups) und der Stopp liegt unter dem Einstieg', () => {
  let n = 0;
  for (const [key, a] of Object.entries(W.SWING_ADAPTERS)) for (const v of W.SWING_VARIANTS[key]) for (const seed of [3, 21, 55, 90]) {
    const bars = walk(seed, 0.0014), cut = 700, all = a.prepare({ bars }, v.config)?.setups ?? new Map(), part = a.prepare({ bars: bars.slice(0, cut) }, v.config)?.setups ?? new Map();
    assert.deepEqual([...part], [...all].filter(([i]) => i < cut), `${key} ${v.id}`);
    for (const [i, s] of all) { n++; assert.ok(s.stop < (s.level ?? bars[i].close)); }
  }
  assert.ok(n > 50, `Setups gefunden: ${n}`);
});

test('SWING-2: O’Neil-Ausbruch braucht Volumen und Nähe zum Pivot; Stopp 8 %; 8-Wochen-Regel nach schnellem Anstieg', () => {
  const bars = line(500, (i) => (i < 300 ? 20 + i * 0.1 : i < 400 ? 48 : 50), 1e6);
  bars[400] = mk(400, 49, 51, 48.8, 50.8, 2e6);
  const s = W.oneilSetup(bars, 400); assert.ok(s, 'Ausbruch erkannt'); assert.ok(Math.abs(s.stop - 50.8 * 0.92) < 1e-9);
  assert.equal(W.oneilSetup(bars.map((b, i) => (i === 400 ? { ...b, volume: 1.2e6 } : b)), 400), null, 'zu wenig Volumen');
  assert.equal(W.oneilSetup(bars.map((b, i) => (i === 400 ? { ...b, high: 60, close: 56 } : b)), 400), null, 'zu weit über dem Pivot');
  const exitDay = (fastRise) => {
    const b = bars.map((x) => ({ ...x }));
    for (let i = 401; i < 500; i++) { const c = 50.8 * (1 + Math.min(0.25, (i - 400) * (fastRise ? 0.03 : 0.01))); b[i] = mk(i, c * 0.999, c * 1.003, c * 0.997, c); }
    const cfg = W.ONEIL_CONFIG, r = runResearchLifecycle({ calendar: CAL.slice(350, 500), securities: [{ id: 'A', bars: b, terminal: null }] }, { adapter: W.SWING_ADAPTERS.ONEIL_CANSLIM, config: cfg });
    const t = r.trades[0]; assert.equal(r.reconciliation.pass, true); return t;
  };
  assert.equal(exitDay(false).exitReason, 'ONEIL_PROFIT_TARGET');
  assert.ok(exitDay(true).heldSessions >= W.ONEIL_CONFIG.holdSessions, '+20 % in 3 Wochen: mindestens 8 Wochen gehalten');
});

test('SWING-3: RS-Perzentil filtert auf die stärksten Titel; EMA-Marktlage ist kausal', () => {
  const d = ds(), th = W.rsThresholds(d), date = '2016-12-01', i = CAL.indexOf(date);
  const pass = (q) => d.securities.filter((s) => W.rsPass(s.bars, i, th, q));
  assert.ok(pass(90).length >= 1 && pass(90).length <= pass(80).length && pass(80).length <= 6);
  const best = d.securities.map((s) => [s.id, W.rsScore(s.bars, i)]).sort((a, b) => b[1] - a[1])[0][0];
  assert.ok(pass(90).some((s) => s.id === best));
  const full = W.emaMarketDates(d.benchmark, [21, 50]), part = W.emaMarketDates(d.benchmark.slice(0, 600), [21, 50]);
  assert.deepEqual([...part], [...full].filter((x) => x <= CAL[599])); assert.ok(full.size > 0 && full.size < CAL.length);
});

test('SWING-4: Vergleichslauf je Methode: Filter nur kumulativ, Kassenabgleich, öffentlicher Teil ohne Renditezahl', () => {
  const d = ds(), th = W.rsThresholds(d), methods = {};
  for (const key of W.SWING_METHODS) {
    const r = methods[key] = D.compareSwing(d, key, { th, window: WIN });
    for (const [id, x] of Object.entries(r.steps)) assert.equal(x.reconciliation, true, `${key} ${id}`);
    // Signale statt Trades: ein Filter kann durch freie Plätze mehr Trades ergeben, nie mehr Signale
    assert.ok((r.steps.S2_MARKET.filter.passed ?? 0) <= (r.steps.S1_RS.filter.passed ?? 0), key);
    assert.ok((r.steps.S1_RS.filter.passed ?? 0) <= (r.steps.S0_BASE.filter.passed ?? 0), key);
  }
  for (const k of ['KELL_CYCLE', 'LUK_PULLBACK', 'LEADER_PULLBACK']) assert.ok(methods[k].steps.S0_BASE.trades > 0, k);
  assert.ok(!/cagr|totalReturn|maxDrawdown|hitRate/.test(JSON.stringify(D.publicPart({ receipt: {}, methods }))));
});

test('SWING-5: Reihenfolge-Probe: Lauf 0 ist die Referenz, andere Reihenfolgen sehen dieselben Setups und Gruppen', async () => {
  const { buildGroupStrength } = await import('../source-faithful/research/industry-strength.mjs');
  const d = ds(), th = W.rsThresholds(d), built = buildGroupStrength(d, { groupOf: (s) => (Number((s.id ?? s).slice(-1)) % 2 ? 'G1' : 'G2') }, { minMembers: 2 });
  const a = D.compareSwing(d, 'KELL_CYCLE', { th, window: WIN }), b = D.compareOrder(d, 'KELL_CYCLE', { th, window: WIN, orders: 3 });
  assert.equal(b.steps.S1_RS.runs[0].cagr, a.steps.S1_RS.cagr); assert.equal(b.steps.S1_RS.runs.length, 3);
  const o = D.compareSwing(d, 'POCKET_PIVOT', { th, built, window: WIN }), g = D.compareOrder(d, 'POCKET_PIVOT', { th, built, window: WIN, orders: 3 });
  assert.equal(g.steps.X_GROUP_ONLY.runs[0].cagr, o.steps.X_GROUP_ONLY.cagr);
  // Gruppenprüfung läuft auf der ursprünglichen Identität
  const { SF5_LIFECYCLES } = await import('../source-faithful/research/sf5-lifecycles.mjs'), { prepareAll } = await import('../source-faithful/research/lifecycle-engine.mjs');
  const lc = SF5_LIFECYCLES.find((x) => x.key === 'POCKET_PIVOT'), cfg = lc.variants.find((v) => v.id === 'REF').config;
  const passed = [0, 1].map((k) => { const e = D.reorderedDataset(d, k), prep = prepareAll(e, lc.adapter, cfg), counts = {}, w = D.swingAdapter(lc.adapter, e, prep, { built, techno: ['GROUP'], counts }); for (const s of e.securities) { const c = prep.get(s.id); if (c) s.bars.forEach((_, i) => w.signalAt(c, i, cfg)); } return counts; });
  assert.deepEqual(passed[1], passed[0]); assert.ok(passed[0].passed > 0);
});

test('SWING-6: Marktzustände sind kausal; kaufen und aussteigen schließen sich aus; Placebo hat gleich viel Cash', () => {
  const q = CAL.map((date, i) => ({ date, close: 100 + 0.05 * i + 25 * Math.sin(i / 60) }));
  for (const rule of W.MARKET_RULES) {
    const full = W.marketStates(q, rule), part = W.marketStates(q.slice(0, 600), rule);
    for (const [d, s] of part) assert.deepEqual(s, full.get(d), rule);
    assert.ok([...full.values()].every((s) => !(s.buy && s.exit)), rule);
    assert.equal([...full.values()].some((s) => s.exit), rule.startsWith('CASH'), rule);
  }
  const cash = W.marketStates(q, 'CASH'), dates = CAL.slice(300, 700), n = (m, k) => dates.filter((d) => m.get(d)[k]).length, sh = W.shiftedStates(cash, dates, 90);
  assert.equal(n(sh, 'exit'), n(cash, 'exit')); assert.equal(n(sh, 'buy'), n(cash, 'buy'));
  assert.deepEqual(sh.get(dates[0]), cash.get(dates[90]));
});

test('SWING-7: Cash-Probe: ohne Marktregel gleich dem bisherigen Lauf; mit CASH ist das Depot am Tag nach dem Signal leer', () => {
  const d = ds(), th = W.rsThresholds(d), qqq = d.benchmark, methods = {};
  for (const key of Object.keys(D.CASH_CASES)) {
    const r = methods[key] = D.compareCash(d, key, { qqq, th, window: WIN, orders: 2 });
    for (const x of Object.values(r.steps)) for (const y of x.runs) assert.equal(y.reconciliation, true, key);
  }
  for (const k of ['KELL_CYCLE', 'ONEIL_CANSLIM']) assert.equal(methods[k].steps.NONE.runs[0].cagr, D.compareSwing(d, k, { th, window: WIN }).steps.S1_RS.cagr, k);
  assert.ok(methods.LEADER_MIX.steps.CASH.runs[0].marketExits > 0);
  assert.deepEqual(methods.LEADER_MIX.steps.CASH_SPY.runs, methods.LEADER_MIX.steps.CASH.runs, 'gleicher Index, gleiches Ergebnis');
  assert.ok(!/cagr|maxDrawdown|hitRate/.test(JSON.stringify(D.publicPart({ receipt: {}, methods }))));
  // Depotkurve direkt: am Sitzungsende nach einem Ausstiegssignal keine Position
  const inner = W.LEADER_MIX_ADAPTER, cfg = W.LEADER_MIX_CONFIG, gated = new Map(), barsOf = new Map(), prepared = new Map(), st = W.marketStates(qqq, 'CASH');
  for (const s of d.securities) { const c = inner.prepare(s, cfg); if (c) { prepared.set(s.id, c); gated.set(c, c.setups); barsOf.set(c, s.bars); } }
  const run = runResearchLifecycle(d, { adapter: D.marketAdapter(inner, gated, (c, i) => barsOf.get(c)[i].date, st), config: cfg, prepared });
  let checked = 0; for (let i = 1; i < run.curve.length; i++) if (st.get(run.curve[i - 1].date).exit) { checked++; assert.equal(run.curve[i].positions, 0, run.curve[i].date); }
  assert.ok(checked > 5 && run.trades.length > 0);
});

test('SWING-8: Branchengruppen werden genau dann vorbereitet, wenn eine Methode sie nutzt', () => {
  for (const [k, c] of Object.entries(D.CASH_CASES)) assert.equal(D.needsGroups('cash', [k]), !!c.group, k);
  assert.ok(D.needsGroups('swing', ['KELL_CYCLE']) && D.needsGroups('order', ['KELL_CYCLE']) && !D.needsGroups('waterfall', ['DARVAS']));
});
