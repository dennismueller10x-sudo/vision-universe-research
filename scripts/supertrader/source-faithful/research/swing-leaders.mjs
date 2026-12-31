/**
 * Swing-Leader-Methoden als Forschungslauf auf Tagesbalken (30.12.2026): O'Neil CAN SLIM, Oliver Kell (Zyklus),
 * Martin Luk (Rücksetzer) und eine Mischung „Leader-Rücksetzer“, wie sie in einem öffentlichen Trading-Kanal beschrieben wird.
 * Forschung, nicht zertifiziert; keine Live-Methode. Alle Regeln und Varianten standen vor dem ersten Lauf fest.
 *
 * Quellenlage: O'Neil aus AAII/TraderLion (Pivot, Volumen >= 40 % über Durchschnitt, höchstens 5 % über Pivot, Stopp 7–8 %,
 * Gewinn 20–25 %, 8-Wochen-Regel). Kell und Luk nur aus Zweitquellen, die sich teils widersprechen (Luk: Stopp 1–4 %,
 * Teilverkauf bei 3R oder keiner). Was mit VU gekennzeichnet ist, ist eine eigene Festlegung, keine Zahl der Quelle.
 * Nicht abbildbar: Einstiege auf Minutenbalken, AVWAP, Pyramidisieren, Hebel, Ermessen. Marktlage über SPY statt QQQ (VU).
 */
import { fin, emaSeries, smaSeries, priorHigh, priorLow, priorMean, rawTickAdjusted, eligibleAtPriorSession, RESEARCH_UNIVERSE } from '../common/series.mjs';
import { eligibilityResult, STUDY_LABEL } from './lifecycle-engine.mjs';

export const SWING_VERSION = 'swing-leaders-1.0.0';
const risk = Object.freeze({ mode: 'RISK', riskFraction: 0.005 });
const freeze = (ref, list) => Object.freeze(list.map(([id, changes]) => Object.freeze({ id, changes, config: Object.freeze({ ...ref, ...changes }) })));

export const ONEIL_CONFIG = Object.freeze({ baseMin: 25, baseMax: 325, baseDepthMax: 0.33, priorRise: 0.30, volMult: 1.4, chaseMax: 0.05, stopPct: 0.08, target: 0.20, fastSessions: 15, holdSessions: 40, trail: 'SMA50', intrabarOrder: 'PESSIMISTIC', sizing: Object.freeze({ mode: 'RISK', riskFraction: 0.01 }) });
export const KELL_CONFIG = Object.freeze({ entries: 'POP,CROSSBACK,BASE', stopMax: 0.08, extensionMax: 0.20, trimAbove: 0.30, trail: 'EMA20', intrabarOrder: 'PESSIMISTIC', sizing: risk });
export const LUK_CONFIG = Object.freeze({ stopMax: 0.03, partialR: 3, trail: 'EMA9', intrabarOrder: 'PESSIMISTIC', sizing: risk });
export const LEADER_PULLBACK_CONFIG = Object.freeze({ stopMax: 0.04, partialAt: 0.20, trail: 'EMA21', trailCloses: 2, intrabarOrder: 'PESSIMISTIC', sizing: risk });
/** Mischung der drei Einstiegsarten (O'Neil-Ausbruch, Kell, Leader-Rücksetzer) mit dem Verkaufsplan des Leader-Rücksetzers. */
export const LEADER_MIX_CONFIG = Object.freeze({ stopMax: 0.04, partialAt: 0.20, trail: 'EMA21', trailCloses: 2, intrabarOrder: 'PESSIMISTIC', sizing: risk });
export const SWING_VARIANTS = Object.freeze({
  ONEIL_CANSLIM: freeze(ONEIL_CONFIG, [['REF', {}], ['ALT-NO-TARGET', { target: null }]]),
  KELL_CYCLE: freeze(KELL_CONFIG, [['REF', {}], ['ALT-POP-ONLY', { entries: 'POP' }], ['ALT-CROSSBACK-ONLY', { entries: 'CROSSBACK' }], ['ALT-BASE-ONLY', { entries: 'BASE' }]]),
  LUK_PULLBACK: freeze(LUK_CONFIG, [['REF', {}], ['ALT-NO-PARTIAL-EMA21', { partialR: null, trail: 'EMA21' }], ['ALT-STOP-4', { stopMax: 0.04 }]]),
  LEADER_PULLBACK: freeze(LEADER_PULLBACK_CONFIG, [['REF', {}], ['ALT-TRAIL-SMA10', { trail: 'SMA10' }], ['ALT-STOP-8', { stopMax: 0.08 }]]),
});

const lineOf = (closes, name) => (name.startsWith('EMA') ? emaSeries(closes, Number(name.slice(3))) : smaSeries(closes, Number(name.slice(3))));
const okBar = (b) => fin(b?.open) && fin(b.high) && fin(b.low) && fin(b.close) && fin(b.volume);

// ------------------------------------------------------------------ Setups (kausal: Balken i sieht nur 0..i)
/** O'Neil: Schluss über dem Pivot einer 5–65-Wochen-Basis (Tiefe <= 33 %) nach >= 30 % Anstieg, Volumen >= 1,4 x 50 Tage. */
export function oneilSetup(bars, i, cfg = ONEIL_CONFIG) {
  if (i < 252 || !okBar(bars[i]) || !okBar(bars[i - 1])) return null;
  const c = bars[i].close, near = priorHigh(bars, i, cfg.baseMin);
  if (near === null || !(c > near)) return null; // billige Vorprüfung
  // Pivot: höchstes Hoch der Basis; die Basis reicht zurück bis zum letzten Hoch über dem heutigen Schluss oder baseMax
  let pivot = -Infinity, at = -1; const start = Math.max(0, i - cfg.baseMax);
  for (let k = i - 1; k >= start; k--) { const h = bars[k].high; if (!fin(h)) return null; if (h > c) break; if (h > pivot) { pivot = h; at = k; } }
  if (at < 0 || i - at < cfg.baseMin || !(bars[i - 1].close <= pivot) || !(c > pivot) || c > pivot * (1 + cfg.chaseMax)) return null;
  let lo = Infinity; for (let k = at + 1; k < i; k++) lo = Math.min(lo, bars[k].low);
  if (!(lo > 0) || 1 - lo / pivot > cfg.baseDepthMax) return null;
  const before = priorLow(bars, at, Math.min(at, 126)); if (!(before > 0) || pivot / before - 1 < cfg.priorRise) return null;
  const av = priorMean(bars, i, 50, 'volume'); if (!(av > 0) || bars[i].volume < cfg.volMult * av) return null;
  let hi52 = -Infinity; for (let k = i - 251; k <= i; k++) hi52 = Math.max(hi52, bars[k].high);
  if (c < 0.85 * hi52) return null; // N: höchstens 15 % unter dem 52-Wochen-Hoch
  return { stop: c * (1 - cfg.stopPct), type: 'ON_CLOSE', tag: 'PIVOT' };
}
/** Kell: Wedge Pop, EMA Crossback (erster Rücksetzer nach dem Pop) und Base n' Break an der 10/20-Tage-EMA. */
export function kellSetups(bars, cfg = KELL_CONFIG, L = null) {
  const out = new Map(), closes = bars.map((b) => b.close), want = new Set(cfg.entries.split(','));
  const l = L ?? { e10: emaSeries(closes, 10), e20: emaSeries(closes, 20), s50: smaSeries(closes, 50), s200: smaSeries(closes, 200) };
  let pop = -1; // letzter Wedge Pop, dessen erster Rücksetzer noch aussteht
  for (let i = 200; i < bars.length; i++) {
    const b = bars[i]; if (!okBar(b) || !fin(l.e10[i]) || !fin(l.e20[i]) || !fin(l.s200[i])) { pop = -1; continue; }
    const c = b.close, above = c > l.e10[i] && c > l.e20[i];
    if (c < l.e20[i]) pop = -1;
    if (!(l.s50[i] > l.s200[i]) || !above || c > l.e10[i] * (1 + cfg.extensionMax)) continue;
    let tag = null, stop = null;
    // Pop: mindestens 5 der 10 Schlüsse davor unter der EMA20 (VU), Vortag unter einer der Linien, enge Spanne <= 15 % (VU)
    let below = 0; for (let k = i - 10; k < i; k++) if (fin(l.e20[k]) && closes[k] < l.e20[k]) below++;
    const hi10 = priorHigh(bars, i, 10), lo10 = priorLow(bars, i, 10);
    if (below >= 5 && (closes[i - 1] <= l.e10[i - 1] || closes[i - 1] <= l.e20[i - 1]) && hi10 !== null && lo10 > 0 && hi10 / lo10 - 1 <= 0.15) {
      pop = i; if (want.has('POP')) { tag = 'POP'; stop = Math.min(priorLow(bars, i, 5), b.low); }
    } else if (pop >= 0 && i - pop >= 2 && i - pop <= 20 && b.low <= l.e10[i] && c > b.open) {
      pop = -1; if (want.has('CROSSBACK')) { tag = 'CROSSBACK'; stop = Math.min(b.low, l.e20[i]); }
    }
    if (!tag && want.has('BASE')) {
      // enge Basis: 15 Sitzungen, Spanne <= 12 % (VU), nahe dem 52-Wochen-Hoch, Ausbruch mit überdurchschnittlichem Volumen
      const hi = priorHigh(bars, i, 15), lo = priorLow(bars, i, 15);
      if (hi !== null && lo > 0 && hi / lo - 1 <= 0.12 && c > hi && closes[i - 1] <= hi && c >= 0.9 * (priorHigh(bars, i, 200) ?? Infinity)) {
        const av = priorMean(bars, i, 50, 'volume'); if (av > 0 && b.volume > av) { tag = 'BASE'; stop = Math.min(l.e20[i], b.low); }
      }
    }
    if (tag && stop < c && 1 - stop / c <= cfg.stopMax) out.set(i, { stop, type: 'ON_CLOSE', tag });
  }
  return out;
}
/** Luk: Kurs über steigender EMA9 > EMA21 > EMA50, Rücksetzer an EMA9–EMA21; Kauf über dem Vortageshoch, Stopp Vortagestief. */
export function lukSetups(bars, cfg = LUK_CONFIG) {
  const out = new Map(), closes = bars.map((b) => b.close), e9 = emaSeries(closes, 9), e21 = emaSeries(closes, 21), e50 = emaSeries(closes, 50);
  for (let i = 126; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1]; if (!okBar(b) || !okBar(p) || !fin(e50[i - 5])) continue;
    if (!(e9[i] > e21[i] && e21[i] > e50[i] && e21[i] > e21[i - 5] && e50[i] > e50[i - 5])) continue;
    if (!(b.low <= e9[i] && b.close > e21[i] && b.close > e50[i])) continue;
    if (!(b.high <= p.high) || !(b.low > 0)) continue; // noch Rücksetzer: kein neues Hoch am Signaltag (VU)
    const t = rawTickAdjusted(b); if (1 - b.low / (b.high + t) > cfg.stopMax) continue;
    out.set(i, { stop: b.low, level: b.high + t, type: 'BUY_STOP', tag: 'PULLBACK' });
  }
  return out;
}
/**
 * Leader-Rücksetzer: Minervini-Trend-Template, Rücksetzer an SMA10/EMA21 mit Volumen unter Durchschnitt, dann Schluss über dem
 * Vortageshoch; Stopp unter dem Vortagestief.
 */
export function leaderPullbackSetups(bars, cfg = LEADER_PULLBACK_CONFIG) {
  const out = new Map(), closes = bars.map((b) => b.close);
  const s10 = smaSeries(closes, 10), e21 = emaSeries(closes, 21), s50 = smaSeries(closes, 50), s150 = smaSeries(closes, 150), s200 = smaSeries(closes, 200);
  for (let i = 252; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1]; if (!okBar(b) || !okBar(p) || !fin(s200[i - 22])) continue;
    const c = b.close; if (!(c > p.high) || !(c > e21[i] && c > s10[i])) continue;
    if (!(c > s50[i] && s50[i] > s150[i] && s150[i] > s200[i] && s200[i] > s200[i - 22])) continue;
    let touched = false; for (let k = i - 3; k < i; k++) if (fin(bars[k].low) && fin(s10[k]) && fin(e21[k]) && bars[k].low <= Math.max(s10[k], e21[k])) touched = true;
    if (!touched) continue;
    const av = priorMean(bars, i, 50, 'volume'); if (!(av > 0) || !(p.volume < av)) continue;
    let hi = -Infinity, lo = Infinity, bad = false; for (let k = i - 251; k <= i; k++) { if (!fin(bars[k].high) || !fin(bars[k].low)) { bad = true; break; } hi = Math.max(hi, bars[k].high); lo = Math.min(lo, bars[k].low); }
    if (bad || !(lo > 0) || c < 0.75 * hi || c < 1.3 * lo) continue;
    const stop = Math.min(p.low, b.low); if (!(stop < c) || 1 - stop / c > cfg.stopMax) continue;
    out.set(i, { stop, type: 'ON_CLOSE', tag: 'PULLBACK' });
  }
  return out;
}
/** Trend-Template nach Minervini, kausal je Balken. */
function trendTemplate(bars) {
  const closes = bars.map((b) => b.close), s50 = smaSeries(closes, 50), s150 = smaSeries(closes, 150), s200 = smaSeries(closes, 200);
  return (i) => {
    if (i < 252 || !okBar(bars[i]) || !fin(s200[i - 22])) return false;
    const c = closes[i]; if (!(c > s50[i] && s50[i] > s150[i] && s150[i] > s200[i] && s200[i] > s200[i - 22])) return false;
    let hi = -Infinity, lo = Infinity; for (let k = i - 251; k <= i; k++) { if (!fin(bars[k].high) || !fin(bars[k].low)) return false; hi = Math.max(hi, bars[k].high); lo = Math.min(lo, bars[k].low); }
    return lo > 0 && c >= 0.75 * hi && c >= 1.3 * lo;
  };
}
/** Alle drei Einstiegsarten im Trend-Template; der Stopp liegt höchstens stopMax unter dem Kauf (weiter entfernte rücken heran). */
export function leaderMixSetups(bars, cfg = LEADER_MIX_CONFIG) {
  const out = new Map(), ok = trendTemplate(bars);
  const parts = [perBar(oneilSetup)(bars, ONEIL_CONFIG), kellSetups(bars, KELL_CONFIG), leaderPullbackSetups(bars, { ...LEADER_PULLBACK_CONFIG, stopMax: Math.max(cfg.stopMax, 0.08) })];
  for (const m of parts) for (const [i, s] of m) if (!out.has(i) && ok(i)) out.set(i, { stop: Math.max(s.stop, bars[i].close * (1 - cfg.stopMax)), type: 'ON_CLOSE', tag: s.tag });
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}
const perBar = (fn) => (bars, cfg) => { const m = new Map(); for (let i = 0; i < bars.length; i++) { const s = fn(bars, i, cfg); if (s) m.set(i, s); } return m; };

// ------------------------------------------------------------------ Adapter
function adapter(strategy, setupsOf, onClose) {
  return Object.freeze({
    strategy, version: SWING_VERSION, methodVersion: SWING_VERSION, label: STUDY_LABEL.MODEL, sourceMaxPositionWeight: 0.25,
    validateConfig: (cfg) => (cfg.sizing?.mode === 'RISK' && cfg.sizing.riskFraction > 0 && cfg.sizing.riskFraction <= 0.01 ? [] : ['RISK_FRACTION']),
    prepareKey: (cfg) => JSON.stringify(cfg),
    prepare(security, cfg) {
      const bars = security.bars, setups = setupsOf(bars, cfg); if (!setups.size) return null;
      for (const [i, s] of setups) { s.i = i; s.date = bars[i].date; }
      return { setups, bars, trail: lineOf(bars.map((b) => b.close), cfg.trail), s10: strategy === 'KELL_CYCLE' ? smaSeries(bars.map((b) => b.close), 10) : null };
    },
    signalAt: (ctx, i) => ctx.setups.get(i) ?? null,
    eligibility({ setup, bars, i, cfg }) {
      const blockers = setup.type === 'ON_CLOSE' && !(bars[i].close > setup.stop) ? [{ code: 'STOP_NOT_BELOW_ENTRY', rule: 'SWING-STOP', class: 'MODEL_ASSUMPTION' }] : [];
      const order = setup.type === 'BUY_STOP' ? { type: 'BUY_STOP', level: setup.level, stop: setup.stop, maxPlannedLoss: cfg.stopMax } : { type: 'ON_CLOSE', stop: setup.stop };
      return eligibilityResult({ strategy, bars, i, blockers, openManualDecisions: [], order: { ...order, rule: `${strategy} ${setup.tag}` } });
    },
    onClose(pos, ctx, i, api, cfg) { const c = ctx.bars[i].close; if (fin(c) && i > pos.entryIndex) onClose(pos, c, ctx, i, api, cfg); },
  });
}
const belowTrail = (c, ctx, i) => fin(ctx.trail[i]) && c < ctx.trail[i];
function third(pos, api, rule) { pos.state.partialDone = true; api.scheduleExit(1 / 3, `${rule}_PARTIAL`); api.raiseStop(pos.entry, `${rule}_BREAKEVEN`); }

const leaderExit = (pos, c, ctx, i, api, cfg) => {
  pos.state.under = belowTrail(c, ctx, i) ? (pos.state.under || 0) + 1 : 0;
  if (pos.state.under >= cfg.trailCloses) { api.scheduleExit(1, 'LEADER_TRAIL'); return; }
  if (!pos.state.partialDone && c >= pos.entry * (1 + cfg.partialAt)) third(pos, api, 'LEADER_20PCT');
};
export const LEADER_MIX_ADAPTER = adapter('LEADER_MIX', leaderMixSetups, leaderExit);
export const SWING_ADAPTERS = Object.freeze({
  ONEIL_CANSLIM: adapter('ONEIL_CANSLIM', perBar(oneilSetup), (pos, c, ctx, i, api, cfg) => {
    const held = i - pos.entryIndex;
    if (cfg.target && !pos.state.fast && c >= pos.entry * (1 + cfg.target)) {
      if (held <= cfg.fastSessions) pos.state.fast = true; else { api.scheduleExit(1, 'ONEIL_PROFIT_TARGET'); return; }
    }
    if (pos.state.fast && held < cfg.holdSessions) return; // 8-Wochen-Regel: nur der Anfangsstopp gilt
    if (belowTrail(c, ctx, i)) api.scheduleExit(1, 'ONEIL_CLOSE_BELOW_SMA50');
  }),
  KELL_CYCLE: adapter('KELL_CYCLE', (bars, cfg) => kellSetups(bars, cfg), (pos, c, ctx, i, api, cfg) => {
    if (belowTrail(c, ctx, i)) { api.scheduleExit(1, 'KELL_WEDGE_DROP'); return; }
    if (!pos.state.partialDone && fin(ctx.s10[i]) && c >= ctx.s10[i] * (1 + cfg.trimAbove)) third(pos, api, 'KELL_EXTENSION');
  }),
  LUK_PULLBACK: adapter('LUK_PULLBACK', lukSetups, (pos, c, ctx, i, api, cfg) => {
    if (belowTrail(c, ctx, i)) { api.scheduleExit(1, 'LUK_TRAIL'); return; }
    if (cfg.partialR && !pos.state.partialDone && c >= pos.entry + cfg.partialR * (pos.entry - pos.initialStop)) third(pos, api, 'LUK_3R');
  }),
  LEADER_PULLBACK: adapter('LEADER_PULLBACK', leaderPullbackSetups, leaderExit),
});

// ------------------------------------------------------------------ Relative Stärke und Marktlage
/** RS-Wert nach IBD-Art (öffentliche Näherung): doppeltes Gewicht auf 63 Sitzungen, dazu 126, 189 und 252. */
export function rsScore(bars, i) {
  const c = bars[i]?.close; if (i < 252 || !fin(c)) return null;
  let s = 0; for (const [n, w] of [[63, 2], [126, 1], [189, 1], [252, 1]]) { const p = bars[i - n].close; if (!(p > 0)) return null; s += w * (c / p); }
  return s / 5;
}
/** Schwelle je Datum: RS-Wert am gegebenen Perzentil aller an diesem Tag handelbaren Titel (Forschungsuniversum). */
export function rsThresholds(ds, { percentiles = [80, 90], universe = RESEARCH_UNIVERSE } = {}) {
  const byDate = new Map();
  for (const s of ds.securities) for (let i = 252; i < s.bars.length; i++) {
    const v = rsScore(s.bars, i); if (v === null || !eligibleAtPriorSession(s.bars, i + 1, universe)) continue;
    const d = s.bars[i].date; let a = byDate.get(d); if (!a) byDate.set(d, (a = [])); a.push(v);
  }
  for (const [d, a] of byDate) { a.sort((x, y) => x - y); byDate.set(d, a.length < 2 ? null : Object.fromEntries(percentiles.map((q) => [q, a[Math.ceil((q / 100) * (a.length - 1))]]))); }
  return byDate;
}
export const rsPass = (bars, i, th, q) => { const v = rsScore(bars, i), t = th.get(bars[i]?.date)?.[q]; return v !== null && fin(t) && v >= t; };
/** Handelstage, an denen der Index über allen genannten EMAs schließt (Schluss des Signaltags, kausal). */
export function emaMarketDates(benchmark, spans) {
  const c = benchmark.map((b) => b.close), lines = spans.map((n) => emaSeries(c, n));
  return new Set(benchmark.filter((_, i) => lines.every((l) => fin(l[i]) && c[i] > l[i])).map((b) => b.date));
}

/** Regeln je Methode, vorab festgelegt. rs = Mindest-Perzentil; market = EMA-Spannen oder 'SMA200'; growth = EPS/Umsatz zum Vorjahr. */
export const SWING_RULES = Object.freeze({
  ONEIL_CANSLIM: Object.freeze({ rs: 80, market: 'SMA200', growth: Object.freeze({ eps: 0.25, revenue: 0 }) }),
  KELL_CYCLE: Object.freeze({ rs: 90, market: [10], growth: Object.freeze({ eps: 0.25, revenue: 0.10 }) }),
  LUK_PULLBACK: Object.freeze({ rs: 90, market: [50], growth: null }),
  LEADER_PULLBACK: Object.freeze({ rs: 90, market: [21, 50], growth: Object.freeze({ eps: 0.25, revenue: 0.10 }) }),
});
/** Vorhandene Methoden, auf die dieselbe Auswahl (RS 90, Marktlage SPY > EMA21 und EMA50) übertragen wird. */
export const SWING_OVERLAY = Object.freeze(['POCKET_PIVOT', 'WEINSTEIN_INVESTOR', 'WEINSTEIN_TRADER', 'DARVAS']);
export const SWING_METHODS = Object.freeze([...Object.keys(SWING_RULES), ...SWING_OVERLAY]);

// ------------------------------------------------------------------ Kompletter Ausstieg bei schwachem Markt (31.12.2026)
/**
 * Marktzustände je Handelstag aus dem Schluss eines Index (kausal). buy = neue Käufe erlaubt, exit = alles zum nächsten Eröffnungskurs
 * verkaufen. Quelle: öffentliche Beiträge des Kanals (QQQ unter EMA21 und EMA50: 100 % Cash; Käufe wieder darüber).
 *  BLOCK      kaufen nur über EMA21 und EMA50, bestehende Positionen laufen weiter (bisheriger Test, jetzt mit QQQ);
 *  CASH       wie BLOCK, dazu Komplettausstieg unter EMA21 und EMA50;
 *  CASH_FAST  kaufen über EMA21, Komplettausstieg darunter;
 *  CASH_200   kaufen über SMA200, Komplettausstieg darunter.
 */
export const MARKET_RULES = Object.freeze(['NONE', 'BLOCK', 'CASH', 'CASH_FAST', 'CASH_200']);
export function marketStates(benchmark, rule) {
  const c = benchmark.map((b) => b.close), e21 = emaSeries(c, 21), e50 = emaSeries(c, 50), s200 = smaSeries(c, 200), out = new Map();
  if (!MARKET_RULES.includes(rule)) throw new Error(`UNKNOWN_MARKET_RULE ${rule}`);
  benchmark.forEach((b, i) => {
    const l = rule === 'CASH_FAST' ? [e21[i]] : rule === 'CASH_200' ? [s200[i]] : [e21[i], e50[i]];
    if (rule === 'NONE') { out.set(b.date, { buy: true, exit: false }); return; }
    const known = fin(c[i]) && l.every(fin);
    out.set(b.date, { buy: known && l.every((x) => c[i] > x), exit: known && rule !== 'BLOCK' && l.every((x) => c[i] < x) });
  });
  return out;
}
/** Placebo: dieselbe Folge von Zuständen, um n Handelstage im Kreis verschoben (gleich viel Cash, falscher Zeitpunkt). */
export function shiftedStates(states, dates, n) {
  const v = dates.map((d) => states.get(d) ?? { buy: false, exit: false });
  return new Map(dates.map((d, i) => [d, v[(i + n) % v.length]]));
}
