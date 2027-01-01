/**
 * Leerverkaufs-Labor für Kullamägis Parabolic Short (C10): dieselbe Abrechnung wie kk-ep-parabolic.mjs#runParabolicShort, aber mit
 * vorab berechneten Signalen und Stellschrauben (Marktlage, Anstieg, Serie, Ziel, Stopp, Haltedauer, Größe, Zahlen, Umsatz).
 * Auswahl nur auf 2016–2020 wie im Methoden-Labor. Forschung, nicht zertifiziert. Leihgebühr und Leihbarkeit sind Annahmen: Es gibt
 * keine Historie, kleine, stark gestiegene Werte sind oft gar nicht leihbar.
 */
import { fin, smaAt, eligibleAtPriorSession, RESEARCH_UNIVERSE } from '../common/series.mjs';
import { PS_REFERENCE_CONFIG } from './kk-ep-parabolic.mjs';
import { labMetrics, lineOf, LAB_ORDERS, labSearch, checkSearch, combine } from './method-lab.mjs';
import { fillRank } from './minervini-execution.mjs';
import { marketStates } from './swing-leaders.mjs';
export const SHORT_LAB_VERSION = 'short-lab-1.0.0';
const WIN = PS_REFERENCE_CONFIG.riseWindow;

/** Alle roten Tage nach mindestens einem Anstiegstag mit Anstieg ≥ 30 % in 20 Sitzungen; die Regeln filtern erst im Lauf. */
export function buildShortPlan(ds, { from, to }, { minRise = 0.3, universe = RESEARCH_UNIVERSE } = {}) {
  const calendar = ds.calendar.filter((d) => d >= from && d <= to), tOf = new Map(calendar.map((d, t) => [d, t])), secs = [], signals = [];
  for (const s of ds.securities) {
    const bars = s.bars, own = [];
    for (let i = WIN + 2; i < bars.length; i++) {
      const b = bars[i], p = bars[i - 1], t = tOf.get(b.date); if (t === undefined || !fin(b.open) || !fin(b.close) || !fin(b.high) || !(p.close > 0) || !(b.close < b.open && b.close < p.close && b.high > b.close)) continue;
      if (s.terminal && s.terminal.date <= b.date) continue;
      let lo = Infinity, ok = true; for (let k = i - WIN; k < i; k++) { if (!fin(bars[k].low)) { ok = false; break; } lo = Math.min(lo, bars[k].low); } if (!ok || !(lo > 0)) continue;
      const rise = p.close / lo - 1; if (!(rise >= minRise)) continue;
      let streak = 0; while (i - 1 - streak > 0 && bars[i - 1 - streak].close > bars[i - 2 - streak]?.close) streak++; if (!streak || i < WIN + streak + 2 && i < WIN + 5) continue;
      if (!eligibleAtPriorSession(bars, i, universe)) continue;
      let dv = 0; for (let k = i - 20; k < i; k++) { if (!fin(bars[k].close) || !fin(bars[k].volume)) { dv = null; break; } dv += bars[k].close * bars[k].volume; }
      own.push({ s: secs.length, t, i, rise, streak, dv: dv === null ? null : dv / 20 });
    }
    if (!own.length) continue;
    const at = new Int32Array(calendar.length).fill(-1); bars.forEach((b, i) => { const t = tOf.get(b.date); if (t !== undefined) at[t] = i; });
    secs.push({ id: s.id, s, bars, at, terminal: s.terminal ?? null }); signals.push(...own);
  }
  return { calendar, secs, signals };
}
const nextReport = (dates, id, calendar, t, n) => { const e = dates.get(id); if (!e) return false; const hi = calendar[Math.min(calendar.length - 1, t + n)]; return e.some((d) => d > calendar[t] && d <= hi); };
/** Ein Lauf. o: { cfg, filters, states, stop(g,x,entry), target (Linienname), hold, rank, earnings }. Ab Reihenfolge 1 fällt je Lauf ein anderes Zehntel der Signale weg. */
export function runShortLab(plan, o = {}, { order = 0, split, slippageBps = 3, commissionBps = 1, initialCapital = 100000, details = false } = {}) {
  const cfg = { ...PS_REFERENCE_CONFIG, ...o.cfg }, slip = slippageBps / 1e4, fee = commissionBps / 1e4, { calendar, secs } = plan, T = calendar.length, day = Array.from({ length: T }, () => null), line = o.target ?? null;
  for (const g of plan.signals) {
    const need = fin(g.dv) && g.dv >= cfg.largeDollarVolume ? cfg.riseLarge : cfg.riseSmall; if (!(g.rise >= need) || g.streak < cfg.upStreak || (o.filters && !o.filters.every((f) => f(g, secs[g.s])))) continue;
    if (order && fillRank('drop', `${order}|${g.s}|${g.t}`) % 10 === 0) continue; if (o.states && !o.states.get(calendar[g.t])?.short) continue;
    if (o.earnings && nextReport(o.earnings, secs[g.s].id, calendar, g.t, 10)) continue; (day[g.t] ??= []).push(g);
  }
  const score = o.rank ?? ((g) => g.rise), target = (x, i) => (line ? lineOf(x.bars, line)[i] : smaAt(x.bars, i, cfg.targetMa)), pos = new Map(), trades = [], curve = new Float64Array(T); let cash = initialCapital, expo = 0, realized = 0, flows = 0;
  const mv = () => { let v = 0; for (const p of pos.values()) v += p.shares * p.last; return v; };
  const cover = (p, px, t, reason) => { const gross = p.shares * px * (1 + slip), f = gross * fee; cash -= gross + f; flows += gross; const pnl = p.proceeds - gross - f - p.carry; realized += pnl; trades.push({ id: p.x.id, entryDate: calendar[p.t0], exitDate: calendar[t], reason, pnl }); pos.delete(p.s); };
  for (let t = 0; t < T; t++) {
    const eq = cash - mv();
    for (const p of [...pos.values()]) {
      const i = p.x.at[t]; if (i < 0) continue; const b = p.x.bars[i]; p.sessions++;
      let c = p.shares * p.last * (cfg.borrowPa / 252); if (fin(b.dividend) && b.dividend > 0) c += p.shares * b.dividend; cash -= c; p.carry += c;
      if (!fin(b.open) || !fin(b.high) || !fin(b.low)) continue;
      if (o.hold && p.sessions > o.hold) { cover(p, b.open, t, `HOLD_${o.hold}`); continue; }
      if (b.high >= p.stop) { cover(p, Math.max(b.open, p.stop), t, 'STOP'); continue; }
      if (!o.noTarget && fin(p.target) && b.low <= p.target) cover(p, Math.min(b.open, p.target), t, 'TARGET');
    }
    for (const p of pos.values()) { const i = p.x.at[t]; if (i >= 0) { if (fin(p.x.bars[i].close)) p.last = p.x.bars[i].close; p.target = target(p.x, i); } }
    for (const p of [...pos.values()]) if (p.x.terminal?.date === calendar[t]) cover(p, p.last, t, 'TERMINAL');
    for (const g of (day[t] ?? []).sort((a, b) => score(b, secs[b.s]) - score(a, secs[a.s]) || (secs[a.s].id < secs[b.s].id ? -1 : 1))) {
      if (pos.size >= cfg.maxOpen) break; if (pos.has(g.s)) continue;
      const x = secs[g.s], b = x.bars[g.i], entry = b.close * (1 - slip), stop = o.stop ? o.stop(g, x, entry) : b.high, risk = stop - entry; if (!(risk > 0)) continue;
      const shares = Math.min(Math.floor((eq * cfg.riskFraction) / risk), Math.floor((eq * cfg.maxWeight) / entry), Math.floor((eq * cfg.maxGrossShort - mv()) / entry)); if (!(shares > 0)) continue;
      const gross = shares * entry, f = gross * fee; cash += gross - f; flows += gross; pos.set(g.s, { s: g.s, x, t0: t, stop, shares, proceeds: gross - f, carry: 0, sessions: 1, last: b.close, target: target(x, g.i) });
    }
    const m = mv(); curve[t] = cash - m; expo += curve[t] > 0 ? m / curve[t] : 0; if (!(curve[t] > 0)) { curve.fill(1e-9, t); break; } // Totalverlust
  }
  let open = 0; for (const p of pos.values()) open += p.proceeds - p.shares * p.last - p.carry;
  const end = curve[T - 1], out = { ...labMetrics(calendar, curve, { initial: initialCapital, ...(split ? { split } : {}) }), exposure: expo / T, trades: trades.length + pos.size, hitRate: trades.length ? trades.filter((x) => x.pnl > 0).length / trades.length : null, adds: 0, reconciliation: end <= 1e-6 || Math.abs(initialCapital + realized + open - end) <= 1e-6 * Math.max(initialCapital, flows) };
  return details ? { ...out, curve, tradeList: trades } : out;
}
/** Stellschrauben des Leerverkaufs, vorab festgelegt. */
export function shortLevers({ qqq, spy, earnings = null }) {
  const L = {}, put = (c, id, o) => { (L[c] ??= {})[id] = o; }, st = (src, mode, weak) => ({ states: new Map([...marketStates(src, mode)].map(([d, s]) => [d, { short: weak ? !s.buy : s.buy }])) }), atr = (g, x) => lineOf(x.bars, 'ATR20')[g.i];
  put('market', 'WEAK_21', st(qqq, 'BLOCK', true)); put('market', 'STRONG_21', st(qqq, 'BLOCK', false)); put('market', 'BELOW_200', st(qqq, 'CASH_200', true)); put('market', 'ABOVE_200', st(qqq, 'CASH_200', false)); put('market', 'SPY_BELOW_200', st(spy, 'CASH_200', true));
  for (const r of [0.3, 0.5, 1, 2, 3]) put('rise', `RISE_${r * 100}`, { cfg: { riseLarge: r, riseSmall: r } }); put('rise', 'LARGE_ONLY', { cfg: { riseSmall: Infinity } }); put('rise', 'SMALL_ONLY', { cfg: { riseLarge: Infinity } });
  for (const n of [1, 2, 4, 5]) put('streak', `STREAK_${n}`, { cfg: { upStreak: n } });
  put('target', 'MA20', { target: 'SMA20' }); put('target', 'MA50', { target: 'SMA50' }); put('target', 'EMA21', { target: 'EMA21' }); for (const n of [1, 3, 5, 10, 20]) put('target', `HOLD_${n}`, { hold: n, noTarget: true });
  put('stop', 'HIGH_1ATR', { stop: (g, x) => x.bars[g.i].high + atr(g, x) }); for (const q of [5, 10, 20, 40]) put('stop', `STOP_${q}`, { stop: (g, x, e) => e * (1 + q / 100) }); put('stop', 'RUN_HIGH', { stop: (g, x) => Math.max(...x.bars.slice(g.i - 3, g.i + 1).map((b) => b.high)) * 1.001 });
  put('size', 'RISK_025', { cfg: { riskFraction: 0.0025 } }); put('size', 'RISK_1', { cfg: { riskFraction: 0.01 } }); put('size', 'FIVE', { cfg: { maxOpen: 5 } }); put('size', 'TWENTY', { cfg: { maxOpen: 20, maxWeight: 0.1 } }); put('size', 'WEIGHT_10', { cfg: { maxWeight: 0.1 } });
  put('select', 'LIQUID_20M', { filters: [(g) => g.dv >= 2e7] }); put('select', 'LIQUID_100M', { filters: [(g) => g.dv >= 1e8] }); put('select', 'DEEP_RED', { filters: [(g, x) => x.bars[g.i].close / x.bars[g.i - 1].close <= 0.95] }); put('select', 'BELOW_200', { filters: [(g, x) => x.bars[g.i].close < lineOf(x.bars, 'SMA200')[g.i]] }); put('select', 'ABOVE_200', { filters: [(g, x) => x.bars[g.i].close > lineOf(x.bars, 'SMA200')[g.i]] });
  put('select', 'CLIMAX_VOLUME', { filters: [(g, x) => { const v = x.bars.slice(Math.max(0, g.i - 50), g.i).map((b) => b.volume); return x.bars[g.i].volume >= 3 * (v.reduce((a, b) => a + b, 0) / v.length); }] });
  put('rank', 'LIQUID_FIRST', { rank: (g) => g.dv ?? 0 }); if (earnings) put('earnings', 'NO_SHORT_10', { earnings });
  return { levers: L, controls: { BORROW_0: () => ({ cfg: { borrowPa: 0 } }), BORROW_50: () => ({ cfg: { borrowPa: 0.5 } }), BORROW_100: () => ({ cfg: { borrowPa: 1 } }) } };
}
export const combineShort = (...os) => { const c = combine(...os); const cfg = Object.assign({}, ...os.filter(Boolean).map((o) => o.cfg)); return { ...c, cfg }; };
export const labShort = (plan, ctx, opts = {}) => labSearch({ key: 'KK_PARABOLIC_SHORT', securities: plan.secs.length, signals: plan.signals.length, base: {}, run: (o, order, split) => runShortLab(plan, o, { order, split }), join: combineShort }, ctx, { orders: LAB_ORDERS, ...opts });
export const checkShort = (plan, ctx, chain, opts) => checkSearch({ key: 'KK_PARABOLIC_SHORT', base: {}, join: combineShort, run: (o, order, extra) => runShortLab(plan, o, { order, ...extra }), costs5: { slippageBps: 15, commissionBps: 5 } }, ctx, chain, opts);
