/**
 * Methoden-Labor (01.01.2027, Owner-Auftrag „alles Denkbare für alle Methoden testen“). Forschung, nicht zertifiziert; keine
 * Live-Methode, keine Änderung an Referenzen, Engines oder Detektoren.
 *
 * Eine schnelle Abrechnung mit denselben Regeln wie research/lifecycle-engine.mjs (Test LAB-1: gleiche Trades und gleiche Kurve),
 * dazu Stellschrauben, die jene Engine nicht kann: Nachkaufen in Stufen, Ausstieg vor Quartalszahlen, Rangfolge, andere Stopps und
 * Ausstiege, gestufter Wiedereinstieg, Zins auf Bargeld. Alle Stellschrauben (LEVERS) standen vor dem ersten Lauf fest.
 *
 * Gegen Zufallsfunde: jede Regel läuft über mehrere Kaufreihenfolgen; ausgewählt wird NUR auf H1 (bis 2020), berichtet wird H2
 * (ab 2021), das bei der Auswahl nicht gesehen wird. H2 ist kein unberührter Zeitraum (frühere Läufe deckten ihn ab).
 * Nicht abbildbar: Minutenbalken, Optionen (keine Kurshistorie), Leerverkäufe und Ermessen.
 */
import * as AC from '../../validation/accounting-contract.mjs';
import { fin, emaSeries, smaSeries, priorHigh, priorLowAvailable, priorMean, rawTickAdjusted, eligibleAtPriorSession, RESEARCH_UNIVERSE } from '../common/series.mjs';
import { SCENARIOS } from '../../validation/portfolio.mjs';
import { fillRank } from './minervini-execution.mjs';
import { fillOrder, protectiveHit, plannedShares, PLATFORM_RESEARCH_PORTFOLIO_POLICY } from './lifecycle-engine.mjs';
import { entryEligibility, fillBuyOrder, EXIT_POLICIES } from './minervini-lifecycle.mjs';
import { turtleN, createBreakoutTracker, entryTrigger, PARAMS as TURTLE_PARAMS } from '../methods/turtle.mjs';
import { rsScore, marketStates, shiftedStates } from './swing-leaders.mjs';

export const LAB_VERSION = 'method-lab-1.0.0';
export const LAB_SPLIT = '2020-12-31';
export const LAB_ORDERS = 8;
const LOW_COSTS = Object.freeze({ slippageBps: 3, commissionBps: 1 });
const risk = (riskFraction) => Object.freeze({ mode: 'RISK', riskFraction }), weight = (w) => Object.freeze({ mode: 'WEIGHT', weight: w });

// ------------------------------------------------------------------ Kennlinien je Titel (kausal, einmal berechnet)
const LINES = new WeakMap();
const typed = (a) => Float64Array.from(a, (x) => (fin(x) ? x : NaN));
/** Linie name je Balkenreihe: EMAn, SMAn oder ATR20 (Wilder, wie Turtle-N). */
export function lineOf(bars, name) {
  let m = LINES.get(bars); if (!m) LINES.set(bars, (m = new Map()));
  let l = m.get(name);
  if (!l) {
    if (name === 'ATR20') l = typed(turtleN(bars));
    else { const c = bars.map((b) => b.close), n = Number(name.slice(3)); l = typed(name.startsWith('EMA') ? emaSeries(c, n) : smaSeries(c, n)); }
    m.set(name, l);
  }
  return l;
}

// ------------------------------------------------------------------ Fahrplan: alle ausführbaren Signale einer Methode
/**
 * Signale einer Methode mit ihrer (deterministischen) Ausführung: { s, i, j, t, close, fill, basis, stop, sameBar }. i = Balken, an
 * dessen Schluss das Signal bekannt ist, j = Balken der Ausführung, t = Handelstag der Ausführung. Nicht ausgelöste Orders fehlen.
 */
export function buildPlan(ds, method, { from, to, universe = RESEARCH_UNIVERSE } = {}) {
  const calendar = ds.calendar.filter((d) => d >= from && d <= to), tOf = new Map(calendar.map((d, t) => [d, t]));
  const secs = [], signals = [];
  for (const s of ds.securities) {
    const ctx = method.prepare(s); if (!ctx) continue;
    const k = secs.length, rows = method.signals ? method.signals(s, ctx, { tOf, universe }) : adapterSignals(s, ctx, method, { calendar, tOf, universe });
    if (!rows.length) continue;
    const last = s.terminal?.date ?? '9999';
    secs.push({ id: s.id, s, bars: s.bars, terminal: s.terminal ?? null, ctx });
    for (const r of rows) if (s.bars[r.i].date < last) { r.s = k; signals.push(r); }
  }
  for (const x of secs) { x.at = new Int32Array(calendar.length).fill(-1); x.bars.forEach((b, i) => { const t = tOf.get(b.date); if (t !== undefined) x.at[t] = i; }); }
  return { calendar, secs, signals };
}
function adapterSignals(s, ctx, { adapter, config }, { calendar, tOf, universe }) {
  const bars = s.bars, out = [], opts = adapter.sameBarCloseConfirmsStop === true ? { closeConfirmsStop: true } : {}, idx = new Map(bars.map((b, i) => [b.date, i]));
  for (let i = 0; i < bars.length; i++) {
    const t = tOf.get(bars[i].date); if (t === undefined) continue;
    const setup = adapter.signalAt(ctx, i, config); if (!setup) continue;
    const el = adapter.eligibility({ ctx, setup, bars, i, cfg: config }); if (el.blockers.length) continue;
    const close = el.order.type === 'ON_CLOSE', stop = fin(el.order.stop) ? el.order.stop : null;
    if (!eligibleAtPriorSession(bars, close || adapter.closeEntry?.(config) ? i : i + 1, universe)) continue;
    if (close) {
      if (!AC.isExecutableBar(bars[i], 'close') || (stop !== null && !(bars[i].close > stop))) continue;
      out.push({ i, j: i, t, close, fill: bars[i].close, basis: 'CLOSE', stop, sameBar: null, setup }); continue;
    }
    const j = idx.get(calendar[t + 1]); if (j === undefined) continue;
    const f = fillOrder(bars[j], el.order, opts); if (f.status !== 'FILLED') continue;
    out.push({ i, j, t: t + 1, close, fill: f.fill, basis: f.basis, stop, sameBar: f.sameBarStop, setup });
  }
  return out;
}
/** Minervini SEPA / Power Play auf derselben Abrechnung: Setups, Orderprüfung und Ausstiege aus minervini-lifecycle.mjs. */
export function minerviniMethod(strategy, setupIndex, config) {
  const P = EXIT_POLICIES[config.exitPolicy];
  return {
    key: `MINERVINI_${strategy}`, config: { ...config, sizing: risk(config.riskFraction) }, needsOpen: true,
    prepare: (s) => (setupIndex.index.has(s.id) ? { setups: setupIndex.index.get(s.id) } : null),
    signals(s, ctx, { tOf }) {
      const out = [], bars = s.bars, cal = [...tOf.keys()], idx = new Map(bars.map((b, i) => [b.date, i]));
      for (const [i, setup] of ctx.setups) {
        const t = tOf.get(bars[i]?.date); if (t === undefined) continue;
        const el = entryEligibility({ strategy, setup, bars, k: i + 1, cfg: config }); if (!el.order) continue;
        const j = idx.get(cal[t + 1]); if (j === undefined) continue;
        const f = fillBuyOrder(bars[j], el.order); if (f.status !== 'FILLED') continue;
        out.push({ i, j, t: t + 1, close: false, fill: f.fill, basis: f.basis, stop: el.order.stop, sameBar: f.sameBarStop, setup });
      }
      return out;
    },
    onClose(pos, x, i, api) {
      const c = x.bars[i].close; if (!fin(c)) return;
      const per = pos.entry - pos.initialStop, r = per > 0 ? (c - pos.entry) / per : null;
      if (P.breakevenAtR && !pos.state.be && r !== null && r >= P.breakevenAtR) { pos.state.be = true; api.raiseStop(pos.entry, 'BREAKEVEN'); }
      if (P.ma50AfterBreakeven && pos.stop >= pos.entry) { const m = lineOf(x.bars, 'SMA50')[i]; if (c < m) api.scheduleExit(1, 'MA50_CLOSE_EXIT'); }
    },
  };
}
/** Turtle als Modell auf derselben Abrechnung: Signale und Filter aus methods/turtle.mjs, Stufen zu 1/2 N, Kanalausstieg. */
export function turtleMethod(system, P = TURTLE_PARAMS) {
  return {
    key: `TURTLE_${system}`, config: { intrabarOrder: 'OPTIMISTIC', sizing: risk(0.005) }, nativeAdds: Object.freeze({ mode: 'N', first: 1, stepN: P.addStepN, stopN: P.stopN, max: P.maxUnitsPerMarket }),
    prepare: (s) => (s.bars.length > P[system].entry + 1 ? {} : null),
    signals(s, ctx, { tOf, universe }) {
      const bars = s.bars, N = lineOf(bars, 'ATR20'), tr = P[system].filter ? createBreakoutTracker(bars, [...N].map((x) => (x === x ? x : null)), P, { entryBarOrder: 'OPTIMISTIC_CERTAIN_RULE' }) : null, out = [];
      for (let j = 1; j < bars.length; j++) {
        let before = null;
        if (tr) { const pre = tr.outcome(), r = tr.resolve(j); before = r && r.atOpen ? r.outcome : pre; tr.start(j); }
        const t = tOf.get(bars[j].date); if (t === undefined || t === 0 || !(N[j - 1] > 0) || !AC.isExecutableBar(bars[j], 'open')) continue;
        const e = entryTrigger(bars, j, system, before, P); if (!e || e.trigger === null || !eligibleAtPriorSession(bars, j, universe)) continue;
        const open = bars[j].open >= e.trigger, fill = Math.max(bars[j].open, e.trigger), stop = fill - P.stopN * N[j - 1]; if (!(stop > 0)) continue;
        out.push({ i: j - 1, j, t, close: false, fill, basis: open ? 'OPEN' : 'INTRADAY_LEVEL_TOUCH', stop, sameBar: bars[j].low <= stop ? (open || bars[j].close <= stop ? 'CERTAIN' : 'AMBIGUOUS') : null, setup: { path: e.path } });
      }
      return out;
    },
    onClose(pos, x, i, api) { const l = priorLowAvailable(x.bars, i + 1, P[system].exit); if (l !== null) api.setTrigger({ level: l - rawTickAdjusted(x.bars[i]), strict: false, reason: 'CHANNEL_EXIT' }); },
  };
}
export const adapterMethod = (key, adapter, config, extra = {}) => ({ key, adapter, config, prepare: (s) => adapter.prepare(s, config), onClose: (pos, x, i, api) => adapter.onClose(pos, x.ctx, i, api, config), ...extra });

// ------------------------------------------------------------------ Abrechnung
const median = (a) => { const s = a.filter(fin).sort((x, y) => x - y), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/**
 * Ein Lauf. o: { states, filters, exit, nativeExit, stopRule, adds, sizing, maxOpen, earnings, rank, interest, keep } (siehe LEVERS).
 * order = Nummer der Kaufreihenfolge (0 = Referenz), wie run-st-diagnose#reorderedDataset.
 */
export function runLab(plan, method, o = {}, { order = 0, policy = { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, ...LOW_COSTS }, details = false, split = LAB_SPLIT } = {}) {
  const { calendar, secs } = plan, T = calendar.length, slip = policy.slippageBps / 1e4, fee = policy.commissionBps / 1e4, dataFactor = AC.dataEventFactor(undefined);
  const sizing = o.sizing ?? method.config.sizing, maxOpen = o.maxOpen ?? method.maxOpen ?? policy.maxOpenPositions, optimistic = method.config.intrabarOrder === 'OPTIMISTIC';
  const adds = o.adds ?? method.nativeAdds ?? null, srcCap = method.adapter?.sourceMaxPositionWeight ?? null, name = (x) => (order ? `o${order}~${x.id}` : x.id);
  const day = Array.from({ length: T }, () => null);
  for (const g of plan.signals) {
    if (o.filters && !o.filters.every((f) => f(g, secs[g.s]))) continue;
    if (o.rank && fillRank('drop', `${order}|${g.s}|${g.t}`) % 10 === 0) continue; // Rangfolge lässt keine Reihenfolge übrig: je Lauf fällt ein anderes Zehntel weg
    (day[g.t] ??= []).push(g);
  }
  let cash = policy.initialCapital, flows = 0, interest = 0, seq = 0, realizedAll = 0, lastHeld = new Set();
  const held = new Map(), stale = AC.createStaleTracker(), curve = new Float64Array(T), trades = []; let expo = 0;
  const mv = () => { let v = 0; for (const p of held.values()) v += p.shares * (p.last ?? p.entry); return v; };
  const stateOf = (t) => (o.states ? o.states.get(calendar[t]) ?? { buy: false, exit: false } : { buy: true, exit: false });

  function sell(p, shares, price, t, reason) {
    const gross = shares * price * (1 - slip), f = gross * fee; cash += gross - f; flows += gross + f;
    const part = p.cost * (shares / p.shares); p.realized += gross - f - part; p.cost -= part; p.shares -= shares;
    if (AC.dustDecision(p.shares, price).action === 'WRITE_OFF') { p.realized -= p.cost; p.cost = 0; p.shares = 0; }
    if (p.shares <= 0) { held.delete(p.s); stale.forget(p.s); p.closed = true; realizedAll += p.realized; trades.push({ id: p.x.id, n: p.n, entryDate: calendar[p.t0], exitDate: calendar[t], entry: p.entry, reason, pnl: p.realized, sessions: p.sessions, adds: p.addsDone }); }
  }
  function buyMore(p, want, price) {
    const unit = price * (1 + slip) * (1 + fee), n = Math.min(Math.floor(want + 1e-9), Math.floor(Math.max(0, cash) / unit + 1e-9)); if (!(n > 0)) return false;
    const gross = n * price * (1 + slip), f = gross * fee; cash -= gross + f; flows += gross + f; p.cost += gross + f; p.shares += n; p.addsDone++; return true;
  }
  const api = (p) => ({
    raiseStop(l) { if (fin(l) && (!fin(p.stop) || l > p.stop)) p.stop = l; },
    setTrigger(tr) { p.trigger = tr ? { ...tr } : null; },
    scheduleExit(fraction, reason) { if (p.pending && p.pending.fraction >= 1) return; if (!p.pending || fraction >= 1) p.pending = { fraction, reason }; },
  });
  function atClose(p, i, t) {
    const a = p.api, c = p.x.bars[i].close, st = stateOf(t);
    if (st.exit) { a.scheduleExit(1, 'MARKET_TO_CASH'); return; }
    if (st.half && !p.halved) { p.halved = true; a.scheduleExit(0.5, 'MARKET_HALF'); }
    if (!st.half) p.halved = false;
    if (o.earnings?.out && fin(c) && reportsWithin(p.x, t, 2, 2) && !(fin(o.earnings.buffer) && c >= p.entry * (1 + o.earnings.buffer))) { a.scheduleExit(1, 'BEFORE_EARNINGS'); return; }
    if (o.exit) o.exit(p, p.x, i, a); else method.onClose(p, p.x, i, a);
    if (o.guard) o.guard(p, p.x, i, a);
    if (adds && adds.mode !== 'N' && !p.pending && fin(c) && st.buy && i > p.entryIndex && p.step < adds.steps.length && adds.when(p, p.x, i, adds.steps[p.step])) p.add = adds.steps[p.step].share;
  }
  /** Veröffentlicht der Titel in einer der Sitzungen t+a … t+b Quartalszahlen? Unbekannter Kalender: nein. */
  function reportsWithin(x, t, a, b) {
    const e = o.earnings.dates.get(x.id); if (!e) return false;
    const lo = calendar[t + a - 1] ?? '9999', hi = calendar[Math.min(T - 1, t + b)];
    let l = 0, h = e.length; while (l < h) { const m = (l + h) >> 1; if (e[m] > lo) h = m; else l = m + 1; }
    return l < e.length && e[l] <= hi;
  }
  function enter(g, t, eq) {
    const x = secs[g.s]; if (held.size >= maxOpen) return null;
    let stop = g.stop, same = g.sameBar;
    if (o.stopRule) { stop = o.stopRule(g, x); const b = x.bars[g.j]; same = g.close || !fin(stop) || !(b.low <= stop) ? null : g.basis.startsWith('INTRADAY') ? 'AMBIGUOUS' : 'CERTAIN'; }
    if (fin(stop) && !(g.fill > stop)) return null;
    const z = plannedShares({ sizing, fill: g.fill, stop, equity: eq, policy, sourceMaxPositionWeight: srcCap }); if (!(z.shares > 0)) return null;
    let n = adds && adds.first < 1 ? Math.floor(z.shares * adds.first + 1e-9) : z.shares;
    const scale = stateOf(g.close ? t : t - 1).scale; if (fin(scale)) n = Math.min(n, Math.floor(Math.max(0, scale * eq - mv()) / g.fill));
    const unit = g.fill * (1 + slip) * (1 + fee); n = Math.min(n, Math.floor(Math.max(0, cash) / unit + 1e-9)); if (!(n > 0)) return null;
    const gross = n * g.fill * (1 + slip), f = gross * fee; cash -= gross + f; flows += gross + f;
    const p = { s: g.s, x, n: ++seq, t0: t, entry: g.fill, entryIndex: g.j, initialStop: stop, stop, stopReason: 'STOP', trigger: null, shares: n, planned: z.shares, cost: gross + f, realized: 0, sessions: 1, state: {}, events: [], pending: null, closed: false, step: 0, addsDone: 0, add: null, lastFill: g.fill, N: adds?.mode === 'N' ? lineOf(x.bars, 'ATR20')[g.i] : null, units: 1, peak: g.fill, trade: { setupEvidence: g.setup?.evidence ?? null, signalDate: x.bars[g.i].date } };
    p.api = api(p); held.set(g.s, p); p.same = same; return p;
  }
  /** Turtle-Stufen: weitere Einheit je halbem N über dem letzten Kauf, alle Stopps rücken nach. */
  function unitAdds(p, b, t) {
    while (p.units < adds.max && p.N > 0 && stateOf(t - 1).buy) {
      const lvl = p.lastFill + adds.stepN * p.N; if (!(b.high >= lvl)) return;
      const px = Math.max(b.open, lvl); if (!buyMore(p, p.planned * adds.first, px)) return;
      p.units++; p.lastFill = px; p.api.raiseStop(px - adds.stopN * p.N);
    }
  }

  for (let t = 0; t < T; t++) {
    const eq = cash + mv();
    if (o.interest && t > 0) { const r = cash * (o.interest.get(calendar[t]) ?? 0); cash += r; interest += r; }
    for (const p of [...held.values()].sort((a, b) => a.s - b.s)) {
      const i = p.x.at[t]; if (i < 0) continue; const b = p.x.bars[i]; p.sessions++;
      if (fin(b.dividend) && b.dividend > 0 && p.t0 < t) { const d = p.shares * b.dividend; cash += d; p.realized += d; flows += d; }
      const exec = AC.isExecutableBar(b, 'open');
      if (exec) {
        if (p.pending) { const e = p.pending; p.pending = null; p.add = null; sell(p, e.fraction >= 1 ? p.shares : AC.sellQuantity(p.shares, e.fraction, 1), b.open, t, e.reason); if (p.closed) continue; }
        if (p.add !== null) { if (buyMore(p, p.planned * p.add, b.open) && adds.stopUp) p.api.raiseStop(p.entry); p.add = null; p.step++; }
        const hit = fin(b.low) ? protectiveHit(p, b) : null; if (hit) { sell(p, p.shares, hit.fill, t, hit.reason); continue; }
        if (adds?.mode === 'N') unitAdds(p, b, t);
      } else if (method.needsOpen) continue;
      atClose(p, i, t);
    }
    const today = day[t];
    if (today) {
      const rk = new Map(today.map((g) => [g, fillRank(calendar[t], name(secs[g.s]))])), sc = o.rank ? new Map(today.map((g) => [g, o.rank(g, secs[g.s])])) : null;
      today.sort((a, b) => (sc ? (sc.get(b) ?? -Infinity) - (sc.get(a) ?? -Infinity) || 0 : 0) || rk.get(a) - rk.get(b) || (name(secs[a.s]) < name(secs[b.s]) ? -1 : 1));
      for (const g of today) {
        if (g.close || held.has(g.s) || p0Held(g, t)) continue;
        if (!allowed(g, t - 1)) continue;
        const p = enter(g, t, eq); if (!p) continue;
        if (p.same === 'CERTAIN' || p.same === 'CERTAIN_BY_CLOSE' || (p.same === 'AMBIGUOUS' && !optimistic)) { sell(p, p.shares, p.stop, t, 'STOP_SAME_BAR'); continue; }
        if (adds?.mode === 'N') unitAddsEntryBar(p, secs[g.s].bars[g.j], t);
        atClose(p, g.j, t);
      }
    }
    for (const p of [...held.values()]) {
      const q = p.x.terminal; if (!q || q.date !== calendar[t] || q.cause !== 'LISTING_INACTIVE') continue;
      const i = p.x.at[t], last = i >= 0 && fin(p.x.bars[i].close) ? p.x.bars[i].close : p.last ?? p.entry;
      sell(p, p.shares, SCENARIOS[policy.terminalScenario]({ lastClose: last, distress: q.distress, delistClass: q.delistClass }, slip) / (1 - slip), t, 'TERMINAL_DELISTED');
    }
    const seen = new Map();
    for (const p of held.values()) { const i = p.x.at[t], b = i >= 0 ? p.x.bars[i] : null; if (b && fin(b.close)) { p.last = b.close; seen.set(p.s, { close: b.close, volume: b.volume }); } }
    for (const k of stale.observe([...held.keys()].sort((a, b) => a - b), seen)) { const p = held.get(k); sell(p, p.shares, (p.last ?? p.entry) * dataFactor, t, 'SECURITY_UNAVAILABLE'); }
    if (today) for (const g of today) { if (!g.close || held.has(g.s) || !allowed(g, t)) continue; const p = enter(g, t, eq); if (p) p.last = g.fill; }
    const m = mv(); curve[t] = cash + m; expo += curve[t] > 0 ? m / curve[t] : 0;
    lastHeld = new Set(held.keys());
  }
  if (cash < -AC.reconciliationTolerance(flows, policy.initialCapital)) throw new Error('LAB_NEGATIVE_CASH');
  let open = 0; for (const p of held.values()) open += p.realized + p.shares * (p.last ?? p.entry) - p.cost;
  const gap = Math.abs(policy.initialCapital + realizedAll + interest + open - curve[T - 1]);
  const out = { ...labMetrics(calendar, curve, { initial: policy.initialCapital, split }), exposure: expo / T, trades: trades.length + held.size, hitRate: trades.length ? trades.filter((x) => x.pnl > 0).length / trades.length : null, adds: trades.reduce((n, x) => n + x.adds, 0), reconciliation: gap <= 1e-6 * Math.max(policy.initialCapital, flows) };
  return details ? { ...out, curve, tradeList: trades, open: held.size } : out;

  function allowed(g, t) { const st = t >= 0 ? stateOf(t) : { buy: !o.states }; return st.buy && !(o.earnings?.noBuy && reportsWithin(secs[g.s], Math.max(0, t), 1, o.earnings.noBuy)); }
  /** War der Titel am Schluss der Order noch im Depot, wurde sie nicht aufgegeben (wie die Referenz-Engine). */
  function p0Held(g, t) { return t > 0 && lastHeld.has(g.s); }
  function unitAddsEntryBar(p, b, t) { unitAdds(p, { open: -Infinity, high: b.high }, t); }
}

/** Kennzahlen aus der Kurve: CAGR nach Kalendertagen, größter Rückgang, Sharpe, Jahre und die beiden Hälften. */
export function labMetrics(calendar, curve, { split = LAB_SPLIT, initial = curve[0] } = {}) {
  const years = (a, b) => (Date.parse(b) - Date.parse(a)) / (365.25 * 864e5), T = curve.length, part = (a, b) => {
    const first = a === 0 ? initial : curve[a]; if (b <= a || !(first > 0)) return null;
    let peak = first, dd = 0; for (let t = a; t <= b; t++) { peak = Math.max(peak, curve[t]); dd = Math.min(dd, curve[t] / peak - 1); }
    return { cagr: (curve[b] / first) ** (1 / years(calendar[a], calendar[b])) - 1, maxDrawdown: dd };
  };
  let s = 0, q = 0; for (let t = 0; t < T; t++) { const r = curve[t] / (t ? curve[t - 1] : initial) - 1; s += r; q += r * r; }
  const mean = s / T, sd = Math.sqrt(Math.max(0, (q - T * mean * mean) / (T - 1))), rf = 1.02 ** (1 / 252) - 1, annual = {}; let base = initial;
  for (let t = 0; t < T; t++) if (t === T - 1 || calendar[t + 1].slice(0, 4) !== calendar[t].slice(0, 4)) { annual[calendar[t].slice(0, 4)] = curve[t] / base - 1; base = curve[t]; }
  const k = calendar.findLastIndex((d) => d <= split), all = part(0, T - 1);
  return { cagr: all.cagr, maxDrawdown: all.maxDrawdown, sharpe: sd > 0 ? ((mean - rf) / sd) * Math.sqrt(252) : null, h1: k > 0 ? part(0, k) : null, h2: k > 0 && k < T - 1 ? part(k, T - 1) : null, annual };
}

// ------------------------------------------------------------------ Zusatzdaten: Marktlage, Breite, Stärke, Gruppen, Zins
const memo = (k, fn) => (g, x) => { const c = (g.c ??= {}); return k in c ? c[k] : (c[k] = fn(g, x)); };
const lineAt = (x, name, i) => lineOf(x.bars, name)[i];
/** Follow-Through-Day und Distributionstage nach O'Neil auf einem Index mit Volumen; Zahlen vorab gesetzt (VU-Lesart). */
export function followThroughStates(bench) {
  const out = new Map(), s50 = smaSeries(bench.map((b) => b.close), 50); let on = true, low = Infinity, day = 0; const dist = [];
  bench.forEach((b, i) => {
    const p = bench[i - 1]; if (!p || !fin(b.close) || !fin(b.volume)) { out.set(b.date, { buy: false, exit: false }); return; }
    const r = b.close / p.close - 1, up = b.volume > p.volume;
    if (r <= -0.002 && up) dist.push(i); while (dist.length && dist[0] <= i - 25) dist.shift();
    if (on) { if (dist.length >= 5 && fin(s50[i]) && b.close < s50[i]) { on = false; low = b.low; day = 0; } }
    else if (b.low < low) { low = b.low; day = r > 0 ? 1 : 0; }
    else { if (day > 0 || r > 0) day++; if (day >= 4 && r >= 0.0125 && up) { on = true; dist.length = 0; } }
    out.set(b.date, { buy: on, exit: !on });
  });
  return out;
}
/** Anteil der handelbaren Titel über ihrer 200-Tage-Linie je Handelstag. */
export function breadthAbove200(ds, universe = RESEARCH_UNIVERSE) {
  const m = new Map();
  for (const s of ds.securities) { const l = smaSeries(s.bars.map((b) => b.close), 200); for (let i = 200; i < s.bars.length; i += 1) { if (!fin(l[i]) || !eligibleAtPriorSession(s.bars, i, universe)) continue; const d = s.bars[i].date; let a = m.get(d); if (!a) m.set(d, (a = [0, 0])); a[1]++; if (s.bars[i].close > l[i]) a[0]++; } }
  return new Map([...m].map(([d, [a, n]]) => [d, a / n]));
}
/** Gestufter Wiedereinstieg des Kanals: unter beiden Linien 0 %, über einer 40 %, über beiden 100 % investierbar. */
export function stagedStates(bench) {
  const c = bench.map((b) => b.close), e21 = emaSeries(c, 21), e50 = emaSeries(c, 50);
  return new Map(bench.map((b, i) => { const n = fin(e50[i]) ? (c[i] > e21[i] ? 1 : 0) + (c[i] > e50[i] ? 1 : 0) : 0; return [b.date, { buy: n > 0, exit: fin(e50[i]) && n === 0, scale: n === 2 ? 1 : 0.4 }]; }));
}
/** Tageszins auf Bargeld aus der effektiven Fed Funds Rate des Vortags (Kalendertage / 360). */
export function dailyInterest(calendar, rate) {
  const out = new Map(); let k = -1;
  calendar.forEach((d, t) => { if (!t) return; while (k + 1 < rate.length && rate[k + 1][0] < d) k++; if (k >= 0) out.set(d, (rate[k][1] / 100 / 360) * Math.round((Date.parse(d) - Date.parse(calendar[t - 1])) / 864e5)); });
  return out;
}
/** Stärkste Gruppen: 13-Wochen-Rendite der Branchenreihe bis zur Vorwoche; true für das oberste Fünftel (mechanischer Ersatz für Themen). */
export function topGroups(built, { share = 0.2, weeks = 13 } = {}) {
  const byWeek = new Map();
  for (const [g, x] of built.groups) for (let w = weeks; w < x.weeks.length; w++) { const a = x.weeks[w - weeks].close, b = x.weeks[w].close; if (!(a > 0) || !fin(b)) continue; let r = byWeek.get(x.weeks[w].key); if (!r) byWeek.set(x.weeks[w].key, (r = [])); r.push([g, b / a - 1]); }
  const keys = [...byWeek.keys()].sort(), top = new Map(keys.map((k) => { const r = byWeek.get(k).sort((a, b) => b[1] - a[1]); return [k, new Set(r.slice(0, Math.max(1, Math.round(r.length * share))).map((y) => y[0]))]; }));
  return (group, week) => { const k = keys.findLast((z) => z < week); return !!k && top.get(k).has(group); };
}

// ------------------------------------------------------------------ Stellschrauben (vorab festgelegt)
const exitBelow = (name, n = 1) => (p, x, i, a) => { if (i <= p.entryIndex) return; const c = x.bars[i].close, l = lineAt(x, name, i); p.state.u = c < l ? (p.state.u || 0) + 1 : 0; if (p.state.u >= n) a.scheduleExit(1, `BELOW_${name}`); };
const holdFor = (n) => (p, x, i, a) => { if (i - p.entryIndex >= n - 1) a.scheduleExit(1, `HOLD_${n}`); };
/** Verkaufsplan des Kanals: 20 % ab +20 %, 30 % beim Schluss unter EMA21, Rest beim Schluss unter SMA50. */
function planExit(p, x, i, a) {
  if (i <= p.entryIndex) return; const c = x.bars[i].close; if (!fin(c)) return;
  if (c < lineAt(x, 'SMA50', i)) { a.scheduleExit(1, 'PLAN_SMA50'); return; }
  const left = p.state.left ?? 1;
  if (!p.state.ema && c < lineAt(x, 'EMA21', i)) { p.state.ema = true; p.state.left = left - 0.3; a.scheduleExit(0.3 / left, 'PLAN_EMA21'); return; }
  if (!p.state.up && c >= p.entry * 1.2) { p.state.up = true; p.state.left = left - 0.2; a.scheduleExit(0.2 / left, 'PLAN_20PCT'); }
}
const chandelier = (n) => (p, x, i, a) => { const b = x.bars[i], v = lineAt(x, 'ATR20', i); if (fin(b.close)) { p.peak = Math.max(p.peak, b.close); if (v > 0) a.raiseStop(p.peak - n * v); } };
const gainStep = (p, x, i, s) => x.bars[i].close >= p.entry * (1 + s.at);
const pullStep = (p, x, i) => { const b = x.bars[i], e = lineAt(x, 'EMA21', i); return i - p.entryIndex >= 3 && b.low <= e && b.close > e && b.close > p.entry; };
const steps532 = Object.freeze([{ at: 0.03, share: 0.3 }, { at: 0.06, share: 0.2 }]);

/**
 * Kategorie → Stellschraube → Optionen für runLab. ctx: { qqq, spy, dates, breadth, built, groupOf, top, techno, growth, rs, earnings,
 * interest }. Fehlt eine Datenquelle, fehlen ihre Stellschrauben (im Ergebnis benannt), statt still zu wirken.
 */
export function makeLevers(ctx) {
  const L = {}, put = (cat, id, o) => { (L[cat] ??= {})[id] = o; }, sig = (k, fn) => ({ filters: [memo(k, fn)] });
  const cash = marketStates(ctx.qqq, 'CASH'), slow = marketStates(ctx.qqq, 'CASH_200');
  put('market', 'BLOCK', { states: marketStates(ctx.qqq, 'BLOCK') }); put('market', 'CASH', { states: cash }); put('market', 'CASH_FAST', { states: marketStates(ctx.qqq, 'CASH_FAST') }); put('market', 'CASH_200', { states: slow });
  put('market', 'BLOCK_200', { states: new Map([...slow].map(([d, s]) => [d, { buy: s.buy, exit: false }])) });
  put('market', 'SPY_200', { states: marketStates(ctx.spy, 'CASH_200') }); put('market', 'STAGED', { states: stagedStates(ctx.qqq) });
  put('market', 'HALF', { states: new Map([...cash].map(([d, s]) => [d, { buy: s.buy, exit: false, half: s.exit }])) });
  if (ctx.spy.some((b) => b.volume > 1)) put('market', 'FOLLOW_THROUGH', { states: followThroughStates(ctx.spy) });
  if (ctx.breadth) { let on = true; put('market', 'BREADTH', { states: new Map(ctx.dates.map((d) => { const v = ctx.breadth.get(d); if (fin(v)) on = on ? v >= 0.3 : v >= 0.5; return [d, { buy: on, exit: !on }]; })) }); }
  put('build', 'PYR_503020', { adds: { first: 0.5, steps: steps532, when: gainStep } }); put('build', 'PYR_503020_BE', { adds: { first: 0.5, steps: steps532, when: gainStep, stopUp: true } });
  put('build', 'PYR_WIDE', { adds: { first: 0.5, steps: [{ at: 0.1, share: 0.5 }], when: gainStep, stopUp: true } }); put('build', 'PYR_ATR', { adds: { mode: 'N', first: 0.25, stepN: 0.5, stopN: 2, max: 4 } });
  put('build', 'ADD_PULLBACK', { adds: { first: 0.5, steps: [{ share: 0.5 }], when: pullStep } }); put('build', 'SINGLE', { adds: { first: 1, steps: [], when: () => false } });
  put('size', 'EW5', { sizing: weight(0.2), maxOpen: 5 }); put('size', 'EW10', { sizing: weight(0.1), maxOpen: 10 }); put('size', 'EW20', { sizing: weight(0.05), maxOpen: 20 }); put('size', 'EW40', { sizing: weight(0.025), maxOpen: 40 }); put('size', 'RISK_1', { sizing: risk(0.01) }); put('size', 'RISK_025', { sizing: risk(0.0025), maxOpen: 40 });
  for (const q of [4, 7, 10, 15]) put('stop', `STOP_${q}`, { stopRule: (g) => g.fill * (1 - q / 100) });
  for (const n of [2, 3]) put('stop', `STOP_ATR${n}`, { stopRule: (g, x) => { const v = lineAt(x, 'ATR20', g.i); return v > 0 && g.fill - n * v > 0 ? g.fill - n * v : g.fill * 0.9; } });
  put('exit', 'EMA10', { exit: exitBelow('EMA10') }); put('exit', 'EMA21', { exit: exitBelow('EMA21') }); put('exit', 'EMA21_2', { exit: exitBelow('EMA21', 2) }); put('exit', 'SMA50', { exit: exitBelow('SMA50') }); put('exit', 'SMA200', { exit: exitBelow('SMA200') });
  put('exit', 'PLAN_503020', { exit: planExit }); put('exit', 'CHANDELIER_3', { exit: chandelier(3) }); put('exit', 'CHANDELIER_5', { exit: chandelier(5) });
  for (const n of [20, 60, 126, 252]) put('exit', `HOLD_${n}`, { exit: holdFor(n) });
  put('guard', 'TARGET_20', { guard: (p, x, i, a) => { if (x.bars[i].close >= p.entry * 1.2) a.scheduleExit(1, 'TARGET_20'); } }); put('guard', 'THIRD_AT_20', { guard: (p, x, i, a) => { if (!p.state.g3 && x.bars[i].close >= p.entry * 1.2) { p.state.g3 = true; a.scheduleExit(1 / 3, 'THIRD_AT_20'); a.raiseStop(p.entry); } } });
  put('guard', 'BREAKEVEN_10', { guard: (p, x, i, a) => { if (x.bars[i].close >= p.entry * 1.1) a.raiseStop(p.entry); } }); put('guard', 'TIME_20', { guard: (p, x, i, a) => { if (i - p.entryIndex >= 20 && x.bars[i].close < p.entry) a.scheduleExit(1, 'TIME_20'); } });
  if (ctx.earnings) { const dates = ctx.earnings; put('earnings', 'OUT_BEFORE', { earnings: { dates, out: true, noBuy: 2 } }); put('earnings', 'OUT_NO_BUFFER', { earnings: { dates, out: true, buffer: 0.1, noBuy: 2 } }); put('earnings', 'NO_BUY_10', { earnings: { dates, noBuy: 10 } }); }
  for (const q of [80, 90, 95]) if (ctx.rs) put('select', `RS${q}`, sig(`RS${q}`, (g, x) => { const v = rsScore(x.bars, g.i), h = ctx.rs.get(x.bars[g.i].date)?.[q]; return v !== null && fin(h) && v >= h; }));
  if (ctx.techno) { put('select', 'GROUP', sig('GROUP', (g, x) => ctx.techno(x.s, x.bars[g.i].date, ['GROUP'], true))); put('select', 'LEADER', sig('LEADER', (g, x) => ctx.techno(x.s, x.bars[g.i].date, ['LEADER'], false))); }
  if (ctx.top) put('select', 'TOP_THEMES', sig('TOP_THEMES', (g, x) => { const d = x.bars[g.i].date, grp = ctx.groupOf(x.id, d); return !!grp && ctx.top(grp, ctx.weekKey(d)); }));
  if (ctx.growth) { put('select', 'EPS_UP', sig('EPS_UP', (g, x) => ctx.growth(x.s, x.bars[g.i].date, 0, 0))); put('select', 'EPS_25', sig('EPS_25', (g, x) => ctx.growth(x.s, x.bars[g.i].date, 0.25, 0.1))); }
  put('select', 'NEAR_HIGH', sig('NEAR_HIGH', (g, x) => { const h = priorHigh(x.bars, g.i + 1, 252); return h !== null && x.bars[g.i].close >= 0.9 * h; })); put('select', 'VOLUME_14', sig('VOLUME_14', (g, x) => { const a = priorMean(x.bars, g.i, 50, 'volume'); return a > 0 && x.bars[g.i].volume >= 1.4 * a; }));
  put('select', 'ABOVE_200', sig('ABOVE_200', (g, x) => x.bars[g.i].close > lineAt(x, 'SMA200', g.i))); put('select', 'TREND', sig('TREND', (g, x) => { const c = x.bars[g.i].close, a = lineAt(x, 'SMA50', g.i), b = lineAt(x, 'SMA150', g.i), d = lineAt(x, 'SMA200', g.i); return c > a && a > b && b > d; }));
  const dv = memo('DV', (g, x) => { const a = priorMean(x.bars, g.i + 1, 20, 'volume'); return a * x.bars[g.i].close; }), vola = memo('VOLA', (g, x) => lineAt(x, 'ATR20', g.i) / x.bars[g.i].close), rs = memo('RSV', (g, x) => rsScore(x.bars, g.i) ?? -Infinity);
  put('select', 'LIQUID_20M', { filters: [(g, x) => dv(g, x) >= 2e7] }); put('select', 'LIVELY', { filters: [(g, x) => vola(g, x) >= 0.03] }); put('select', 'CALM', { filters: [(g, x) => vola(g, x) < 0.03] });
  put('rank', 'RANK_RS', { rank: rs }); put('rank', 'RANK_LIQUID', { rank: dv }); put('rank', 'RANK_CALM', { rank: (g, x) => -vola(g, x) }); put('rank', 'RANK_LIVELY', { rank: vola });
  const controls = {}; for (const [id, st] of [['CASH_PLACEBO', cash], ['CASH_200_PLACEBO', slow]]) controls[id] = (k, n) => ({ states: shiftedStates(st, ctx.dates, Math.round(((k + 1) / (n + 1)) * ctx.dates.length)) });
  if (ctx.interest) { controls.INTEREST = () => ({ interest: ctx.interest }); controls.CASH_INTEREST = () => ({ states: cash, interest: ctx.interest }); controls.CASH_200_INTEREST = () => ({ states: slow, interest: ctx.interest }); }
  return { levers: L, controls };
}
/** Fügt Stellschrauben zusammen; Filter addieren sich, jede andere Option kommt aus genau einer Kategorie. */
export const combine = (...os) => os.filter(Boolean).reduce((a, o) => ({ ...a, ...o, ...(a.filters || o.filters ? { filters: [...(a.filters ?? []), ...(o.filters ?? [])] } : {}) }), {});

// ------------------------------------------------------------------ Suche
const col = (runs, h, k = 'cagr') => runs.map((r) => (h ? r[h]?.[k] : r[k]));
export function summarizeRuns(runs, base = null) {
  const q = (h, k) => median(col(runs, h, k)), s = { runs: runs.length, cagr: q(null), min: Math.min(...col(runs)), max: Math.max(...col(runs)), maxDrawdown: q(null, 'maxDrawdown'), sharpe: q(null, 'sharpe'), h1: q('h1'), h2: q('h2'), h2Drawdown: q('h2', 'maxDrawdown'), exposure: q(null, 'exposure'), trades: q(null, 'trades'), hitRate: q(null, 'hitRate'), adds: q(null, 'adds'), reconciliation: runs.every((r) => r.reconciliation), annual: Object.fromEntries(Object.keys(runs[0].annual).map((y) => [y, median(runs.map((r) => r.annual[y]))])) };
  if (base) { const wins = (h) => runs.filter((r, k) => (h ? r[h]?.cagr > base[k][h]?.cagr : r.cagr > base[k].cagr)).length; Object.assign(s, { better: wins(null), betterH1: wins('h1'), betterH2: wins('h2') }); }
  return s;
}
/**
 * Alle Stellschrauben einzeln, danach die schrittweise Kombination: je Runde die Stellschraube einer noch freien Kategorie mit dem
 * besten H1-Median, sofern sie auf H1 in mindestens 6 von 8 Reihenfolgen besser ist als der Stand davor. H2 entscheidet nie mit.
 */
export const labMethod = (plan, method, ctx, opts) => labSearch({ key: method.key, securities: plan.secs.length, signals: plan.signals.length, base: method.base ?? {}, run: (o, order, split) => runLab(plan, method, o, { order, split }), join: combine }, ctx, opts);
/** Dieselbe Suche für jede Abrechnung: bench = { key, securities, signals, base, run(o, order, split), join }. */
export function labSearch(bench, { levers, controls }, { orders = LAB_ORDERS, rounds = 4, minShare = 0.75, split = LAB_SPLIT, log = () => {}, outOfTime = () => false } = {}) {
  const { base, join } = bench, runAll = (o) => Array.from({ length: orders }, (_, k) => bench.run(typeof o === 'function' ? o(k) : o, k, split));
  const b0 = runAll(base), out = { key: bench.key, securities: bench.securities, signals: bench.signals, base: summarizeRuns(b0), levers: {}, controls: {}, search: [] };
  log(`${bench.key} BASE: ${out.base.trades} trades`);
  const flat = Object.entries(levers).flatMap(([cat, m]) => Object.entries(m).map(([id, o]) => ({ cat, id, o })));
  for (const [id, mk] of Object.entries(controls)) out.controls[id] = summarizeRuns(runAll((k) => join(base, mk(k, orders))), b0);
  let cur = base, curRuns = b0; const used = new Set();
  for (let round = 1; round <= rounds; round++) {
    let best = null;
    for (const v of flat) {
      if (used.has(v.cat)) continue; if (outOfTime()) { out.incomplete = `ROUND_${round}`; break; }
      const runs = runAll(join(cur, v.o)), s = summarizeRuns(runs, curRuns);
      if (round === 1) out.levers[`${v.cat}:${v.id}`] = s;
      if (s.trades >= 50 && s.betterH1 >= minShare * orders && s.h1 > median(col(curRuns, 'h1')) && (!best || s.h1 > best.s.h1)) best = { v, s, runs };
    }
    if (out.incomplete || !best) break;
    cur = join(cur, best.v.o); curRuns = best.runs; used.add(best.v.cat);
    out.search.push({ round, lever: `${best.v.cat}:${best.v.id}`, ...best.s, vsBase: { better: best.runs.filter((r, k) => r.cagr > b0[k].cagr).length, betterH2: best.runs.filter((r, k) => r.h2?.cagr > b0[k].h2?.cagr).length } });
    log(`${bench.key} ROUND_${round}: ${best.s.trades} trades`);
  }
  return out;
}

/**
 * Härtetest einer fertigen Kombination (Kette aus 'kategorie:ID', vorab aus dem Labor übernommen): mehr Kaufreihenfolgen, fünffache
 * Kosten, ohne die zehn einträglichsten Titel (Rückschau, nur als Klumpenmaß) und gegen zufällig gezogene Ketten gleicher Länge.
 */
export const checkChain = (plan, method, ctx, chain, opts) => checkSearch({ key: method.key, base: method.base ?? {}, join: combine, run: (o, order, extra) => runLab(plan, method, o, { order, ...extra }), costs5: { policy: { ...PLATFORM_RESEARCH_PORTFOLIO_POLICY, slippageBps: 15, commissionBps: 5 } } }, ctx, chain, opts);
/** Derselbe Härtetest für jede Abrechnung: bench = { key, base, join, run(o, order, extra), costs5 (Zusatz mit fünffachen Kosten) }. */
export function checkSearch(bench, ctx, chain, { orders = 24, random = 24, randomOrders = 4, seed = 'check', log = () => {}, outOfTime = () => false } = {}) {
  const pick = (k) => { const i = k.indexOf(':'), v = ctx.levers[k.slice(0, i)]?.[k.slice(i + 1)]; if (!v) throw new Error(`CHAIN_LEVER_MISSING ${k}`); return v; }, { base, join } = bench, o = join(base, ...chain.map(pick));
  const runs = (x, n, extra = {}) => Array.from({ length: n }, (_, k) => bench.run(x, k, extra)), b = runs(base, orders);
  const detail = runs(o, orders, { details: true }), out = { key: bench.key, chain, base: summarizeRuns(b), final: summarizeRuns(detail, b), perOrder: detail.map((r) => ({ cagr: r.cagr, h1: r.h1?.cagr ?? null, h2: r.h2?.cagr ?? null, maxDrawdown: r.maxDrawdown })) }; log(`${bench.key} BASE: ${out.base.trades} trades`);
  out.costs5 = summarizeRuns(runs(o, 8, bench.costs5), runs(base, 8, bench.costs5));
  out.withoutTop10 = summarizeRuns(detail.slice(0, 8).map((r, k) => { const by = new Map(); for (const t of r.tradeList) by.set(t.id, (by.get(t.id) ?? 0) + t.pnl); const bad = new Set([...by].sort((x, y) => y[1] - x[1]).slice(0, 10).map((y) => y[0])); return bench.run(join(o, { filters: [(g, x) => !bad.has(x.id)] }), k, {}); }));
  const cats = Object.keys(ctx.levers), draws = [];
  for (let n = 0; n < random && !outOfTime(); n++) {
    const order = cats.map((c) => [fillRank(seed, `${n}|${c}`), c]).sort((x, y) => x[0] - y[0]).slice(0, chain.length).map((y) => y[1]), ids = order.map((c) => { const k = Object.keys(ctx.levers[c]); return `${c}:${k[fillRank(seed, `${n}|${c}|id`) % k.length]}`; });
    const s = summarizeRuns(runs(join(base, ...ids.map(pick)), randomOrders)); draws.push({ chain: ids, cagr: s.cagr, h1: s.h1, h2: s.h2, maxDrawdown: s.maxDrawdown });
  }
  const share = (k) => (draws.length ? draws.filter((d) => d[k] < out.final[k]).length / draws.length : null); out.random = { n: draws.length, beatsH1: share('h1'), beatsH2: share('h2'), medianH2: median(draws.map((d) => d.h2)), draws };
  log(`${bench.key} REF: ${out.final.trades} trades`); return out;
}
