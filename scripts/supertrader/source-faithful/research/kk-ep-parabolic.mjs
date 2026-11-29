/**
 * Kullamägi Episodic Pivot (C09) und Parabolic Short/Long (C10) als Forschungslauf auf Tagesbalken.
 * Quelle: qullamaggie.com „3 TIMELESS setups“ (08.01.2021) und „How to master a setup: Episodic Pivots“ (02.11.2021),
 * Regelwerk scripts/supertrader/fidelity/canonical/kullamagi.md §2–§3. Forschung, nicht zertifiziert.
 *
 * Seine Einstiege sind intraday (Opening-Range-Hoch bzw. -Tief, erste rote 5-Min-Kerze, VWAP). Ohne Minutendaten gilt
 * hier die Tagesvariante: Einstieg im Schlusskurs des Signaltags (Schlussauktion, Entscheidung mit dem fertigen Tagesbalken
 * wie ALT-ENTRY-BREAKOUT-DAY-CLOSE beim Breakout). Jede Zahl, die nicht im Text steht, ist eine VU-Konvention und als
 * solche benannt; Varianten sind vorab festgelegt, keine nach dem Ergebnis gewählt.
 *
 * EP (long, über die gemeinsame Forschungs-Engine):
 *  - Gap >= 10 % zur Vorschlusskurs-Basis (KK-015, Text).
 *  - Volumen „Faktor Nr. 1“: im Text vorbörslich bzw. in den ersten 15–30 Minuten schon ein normales Tagesvolumen. Auf
 *    Tagesbalken: Tagesvolumen >= volMult x 50-Tage-Durchschnitt (VU-Konvention, Referenz 3, Varianten 2 und 5).
 *  - Stopp = Tagestief, höchstens 1,5 x ADR20 vom Einstieg (Text: 1x, max. 1,5x ADR/ATR); weiter = kein Trade.
 *  - Ausstieg: „Create your own sell rules“; Text nennt Trailing an der 10/20-Tage-Linie (an anderer Stelle 20/50).
 *    Referenz: Schluss unter SMA20 -> nächste Eröffnung; Varianten SMA10, SMA50 und Teilverkauf 1/3 nach 3 Tagen.
 *  - Varianten aus dem Text: Earnings-EP (EPS- und Umsatzwachstum zum damaligen Stand), „vorher 3–6 Monate seitwärts“.
 *  - Nicht abbildbar: Nachricht/Überraschung, Analysten-Beat, Guidance (keine Daten zum damaligen Stand).
 *
 * Parabolic Short (eigene, einfache Short-Abrechnung, die gemeinsame Engine ist nur long):
 *  - Setup: +50–100 %+ (große Werte) bzw. +300 %+ (kleine Werte) in Tagen/Wochen, 3+ Tage in Folge gestiegen (Text).
 *    Groß/klein: 20-Tage-Dollarumsatz >= 100 Mio. USD (VU). Fenster für den Anstieg: tiefstes Tief der 20 Sitzungen
 *    vor dem Signal bis zum Schluss am Vortag (VU).
 *  - Einstieg: erster roter Tag (Schluss < Eröffnung und < Vorschluss) nach der Serie, short im Schluss (Tagesvariante
 *    der ersten roten 5-Min-Kerze bzw. des ORL).
 *  - Stopp: Tageshoch des Signaltags (Text). Ziel: SMA10 (Referenz) bzw. SMA20 (Variante): Kauforder zum Vortageswert,
 *    gefüllt, wenn das Tief sie erreicht (bei Eröffnung darunter zur Eröffnung).
 *  - Leihgebühr: unbekannt (keine Borrow-Historie), Referenz 10 % p. a., Varianten 0 % und 50 % p. a. (VU).
 * Parabolic Long (Text: nach -50–60 % in wenigen Tagen): -50 % in höchstens 5 Sitzungen, erster grüner Tag, long im
 *  Schluss, Stopp Tagestief, Ziel SMA10 (Schluss darüber -> nächste Eröffnung). Über die gemeinsame Engine.
 */
import { fin, smaAt, eligibleAtPriorSession, RESEARCH_UNIVERSE } from '../common/series.mjs';
import { adr20 } from '../methods/kullamagi.mjs';
import { eligibilityResult, STUDY_LABEL } from './lifecycle-engine.mjs';
import { fundamentalEvidence } from './minervini-components.mjs';

export const KK_EP_PS_VERSION = 'kk-ep-parabolic-1.0.0';
const avgVol = (bars, i, n) => { if (i < n) return null; let s = 0; for (let k = i - n; k < i; k++) { const v = bars[k].volume; if (!fin(v)) return null; s += v; } return s / n; };
const dollarVol = (bars, i, n = 20) => { if (i < n) return null; let s = 0; for (let k = i - n; k < i; k++) { const b = bars[k]; if (!fin(b.close) || !fin(b.volume)) return null; s += b.close * b.volume; } return s / n; };

// ------------------------------------------------------------------ Episodic Pivot
export const EP_REFERENCE_CONFIG = Object.freeze({ gapMin: 0.10, volMult: 3, volWindow: 50, stopMaxAdr: 1.5, trailMa: 20, partialAfter: null, earnings: false, neglect: false, intrabarOrder: 'PESSIMISTIC', sizing: Object.freeze({ mode: 'RISK', riskFraction: 0.005 }) });
export const EP_VARIANTS = Object.freeze([
  { id: 'REF', changes: {} },
  { id: 'ALT-VOL-2X', changes: { volMult: 2 } },
  { id: 'ALT-VOL-5X', changes: { volMult: 5 } },
  { id: 'ALT-TRAIL-MA10', changes: { trailMa: 10 } },
  { id: 'ALT-TRAIL-MA50', changes: { trailMa: 50 } },
  { id: 'ALT-PARTIAL3-THIRD', changes: { partialAfter: 3 } },
  { id: 'ALT-EARNINGS-EP', changes: { earnings: true } },
  { id: 'ALT-NEGLECTED-3-6M', changes: { neglect: true } },
  { id: 'ALT-EARNINGS-NEGLECTED', changes: { earnings: true, neglect: true } },
].map((v) => Object.freeze({ ...v, config: Object.freeze({ ...EP_REFERENCE_CONFIG, ...v.changes }) })));

/** EP-Signal auf Balken i (Entscheidung mit dem fertigen Tagesbalken). */
export function epSetupAt(bars, i, cfg = EP_REFERENCE_CONFIG, fund = null) {
  if (i < 130) return null;
  const b = bars[i], p = bars[i - 1];
  if (!fin(b?.open) || !fin(b.close) || !fin(b.low) || !fin(b.volume) || !(p?.close > 0)) return null;
  const gap = b.open / p.close - 1; if (!(gap >= cfg.gapMin)) return null;
  const av = avgVol(bars, i, cfg.volWindow); if (!(av > 0) || !(b.volume >= cfg.volMult * av)) return null;
  if (cfg.neglect) {
    // „am besten nach 3–6 Monaten seitwärts“: Spanne der 63 Sitzungen vor dem Gap <= 30 % und Kurs nicht im Aufwärtslauf
    let hi = -Infinity, lo = Infinity; for (let k = i - 63; k < i; k++) { hi = Math.max(hi, bars[k].high); lo = Math.min(lo, bars[k].low); }
    if (!(lo > 0) || hi / lo - 1 > 0.30) return null;
  }
  if (cfg.earnings) {
    const f = fundamentalEvidence(fund, b.date);
    if (!(f.status === 'EVIDENCE_ONLY' && fin(f.eps?.latestYoy) && f.eps.latestYoy > 0 && fin(f.revenue?.latestYoy) && f.revenue.latestYoy > 0)) return null;
  }
  return { i, date: b.date, gap, volumeVsAvg: b.volume / av, adr20: adr20(bars, i), evidence: { gap, volumeVsAvg: b.volume / av } };
}

export const KK_EP_ADAPTER = Object.freeze({
  strategy: 'KK_EPISODIC_PIVOT', version: KK_EP_PS_VERSION, methodVersion: KK_EP_PS_VERSION, label: STUDY_LABEL.MODEL,
  sourceMaxPositionWeight: 0.30,
  validateConfig: (cfg) => (cfg.sizing?.mode === 'RISK' && cfg.sizing.riskFraction > 0 && cfg.sizing.riskFraction <= 0.01 ? [] : ['RISK_FRACTION']),
  prepareKey: (cfg) => JSON.stringify([cfg.gapMin, cfg.volMult, cfg.volWindow, cfg.earnings, cfg.neglect]),
  closeEntry: () => true,
  prepare(security, cfg) {
    const bars = security.bars, setups = new Map();
    for (let i = 0; i < bars.length; i++) { const s = epSetupAt(bars, i, cfg, security.fund ?? null); if (s) setups.set(i, s); }
    return setups.size ? { setups, bars } : null;
  },
  signalAt(ctx, i) { return ctx.setups.get(i) ?? null; },
  eligibility({ setup, bars, i, cfg }) {
    const b = bars[i], blockers = [];
    if (!fin(setup.adr20)) blockers.push({ code: 'ADR_NOT_MEASURABLE', rule: 'KK-SF-ADR', class: 'DATA_BLOCKED' });
    else if (!(b.close > b.low)) blockers.push({ code: 'STOP_NOT_BELOW_ENTRY', rule: 'KK-SF-EP-STOP', class: 'SOURCE_EXACT' });
    else if ((b.close / b.low - 1) * 100 > cfg.stopMaxAdr * setup.adr20) blockers.push({ code: 'REJECT_WIDE_STOP', rule: 'KK-SF-EP-STOP (<= 1,5 x ADR)', class: 'SOURCE_EXACT' });
    return eligibilityResult({ strategy: 'KK_EPISODIC_PIVOT', bars, i, blockers, openManualDecisions: ['KK-EP-CATALYST'], order: { type: 'ON_CLOSE', stop: b.low, rule: 'KK-SF-EP-ENTRY daily close / KK-SF-EP-STOP' } });
  },
  onClose(pos, ctx, i, api, cfg) {
    const bars = ctx.bars, c = bars[i].close, after = i - pos.entryIndex;
    if (!fin(c)) return;
    if (cfg.partialAfter && !pos.state.partialDone && after >= cfg.partialAfter) {
      pos.state.partialDone = true;
      if (c > pos.entry) { api.scheduleExit(1 / 3, 'KK_EP_PARTIAL'); api.raiseStop(pos.entry, 'KK-EP-BREAKEVEN'); }
    }
    if (after < 1) return;
    const m = smaAt(bars, i, cfg.trailMa);
    if (fin(m) && c < m) api.scheduleExit(1, `KK_EP_TRAIL_CLOSE_BELOW_MA${cfg.trailMa}`);
  },
});

// ------------------------------------------------------------------ Parabolic Long (Gegenrichtung, long)
export const PL_REFERENCE_CONFIG = Object.freeze({ dropMin: 0.50, dropSessions: 5, targetMa: 10, intrabarOrder: 'PESSIMISTIC', sizing: Object.freeze({ mode: 'RISK', riskFraction: 0.005 }) });
export const PL_VARIANTS = Object.freeze([
  { id: 'REF', changes: {} },
  { id: 'ALT-DROP-60', changes: { dropMin: 0.60 } },
  { id: 'ALT-TARGET-MA20', changes: { targetMa: 20 } },
].map((v) => Object.freeze({ ...v, config: Object.freeze({ ...PL_REFERENCE_CONFIG, ...v.changes }) })));
export function plSetupAt(bars, i, cfg = PL_REFERENCE_CONFIG) {
  if (i < 30) return null;
  const b = bars[i], p = bars[i - 1];
  if (!fin(b?.open) || !fin(b.close) || !fin(b.low) || !(p?.close > 0)) return null;
  if (!(b.close > b.open && b.close > p.close)) return null; // erster grüner Tag
  let hi = -Infinity; for (let k = i - cfg.dropSessions; k < i; k++) { if (!fin(bars[k].high)) return null; hi = Math.max(hi, bars[k].high); }
  const drop = 1 - p.close / hi; if (!(drop >= cfg.dropMin)) return null;
  if (bars[i - 2] && bars[i - 2].close < p.close) return null; // Vortag muss noch fallen (erster grüner Tag nach dem Sturz)
  return { i, date: b.date, drop, evidence: { drop } };
}
export const KK_PL_ADAPTER = Object.freeze({
  strategy: 'KK_PARABOLIC_LONG', version: KK_EP_PS_VERSION, methodVersion: KK_EP_PS_VERSION, label: STUDY_LABEL.MODEL,
  sourceMaxPositionWeight: 0.30,
  validateConfig: (cfg) => (cfg.sizing?.mode === 'RISK' ? [] : ['SIZING']),
  prepareKey: (cfg) => JSON.stringify([cfg.dropMin, cfg.dropSessions]),
  closeEntry: () => true,
  prepare(security, cfg) {
    const bars = security.bars, setups = new Map();
    for (let i = 0; i < bars.length; i++) { const s = plSetupAt(bars, i, cfg); if (s) setups.set(i, s); }
    return setups.size ? { setups, bars } : null;
  },
  signalAt(ctx, i) { return ctx.setups.get(i) ?? null; },
  eligibility({ bars, i }) {
    const b = bars[i], blockers = b.close > b.low ? [] : [{ code: 'STOP_NOT_BELOW_ENTRY', rule: 'KK-SF-PL-STOP', class: 'SOURCE_EXACT' }];
    return eligibilityResult({ strategy: 'KK_PARABOLIC_LONG', bars, i, blockers, openManualDecisions: [], order: { type: 'ON_CLOSE', stop: b.low, rule: 'KK-SF-PL daily close' } });
  },
  onClose(pos, ctx, i, api, cfg) {
    const c = ctx.bars[i].close; if (!fin(c) || i <= pos.entryIndex) return;
    const m = smaAt(ctx.bars, i, cfg.targetMa);
    if (fin(m) && c >= m) api.scheduleExit(1, `KK_PL_TARGET_MA${cfg.targetMa}`);
  },
});

// ------------------------------------------------------------------ Parabolic Short (eigene Abrechnung)
export const PS_REFERENCE_CONFIG = Object.freeze({ largeDollarVolume: 100e6, riseLarge: 0.50, riseSmall: 3.00, riseWindow: 20, upStreak: 3, targetMa: 10, borrowPa: 0.10, riskFraction: 0.005, maxWeight: 0.25, maxOpen: 10, maxGrossShort: 1.0 });
export const PS_VARIANTS = Object.freeze([
  { id: 'REF', changes: {} },
  { id: 'ALT-RISE-100-ALL', changes: { riseLarge: 1.0, riseSmall: 1.0 } },
  { id: 'ALT-TARGET-MA20', changes: { targetMa: 20 } },
  { id: 'ALT-BORROW-0', changes: { borrowPa: 0 } },
  { id: 'ALT-BORROW-50', changes: { borrowPa: 0.50 } },
].map((v) => Object.freeze({ ...v, config: Object.freeze({ ...PS_REFERENCE_CONFIG, ...v.changes }) })));

export function psSetupAt(bars, i, cfg = PS_REFERENCE_CONFIG) {
  if (i < cfg.riseWindow + cfg.upStreak + 2) return null;
  const b = bars[i], p = bars[i - 1];
  if (!fin(b?.open) || !fin(b.close) || !fin(b.high) || !(p?.close > 0)) return null;
  if (!(b.close < b.open && b.close < p.close)) return null; // erster roter Tag
  for (let k = i - cfg.upStreak; k < i; k++) if (!(bars[k].close > bars[k - 1].close)) return null; // Serie bis zum Vortag
  let lo = Infinity; for (let k = i - cfg.riseWindow; k < i; k++) { if (!fin(bars[k].low)) return null; lo = Math.min(lo, bars[k].low); }
  if (!(lo > 0)) return null;
  const rise = p.close / lo - 1, dv = dollarVol(bars, i);
  const need = fin(dv) && dv >= cfg.largeDollarVolume ? cfg.riseLarge : cfg.riseSmall;
  if (!(rise >= need)) return null;
  if (!(b.high > b.close)) return null;
  return { i, date: b.date, rise, stop: b.high, large: need === cfg.riseLarge };
}

/** Short-Buch: Kapital 100.000, Risiko je Trade bis zum Stopp, Leihgebühr täglich auf den Marktwert. */
export function runParabolicShort(ds, { cfg = PS_REFERENCE_CONFIG, from, to, slippageBps = 3, commissionBps = 1, universe = RESEARCH_UNIVERSE, initialCapital = 100000 } = {}) {
  const slip = slippageBps / 1e4, fee = commissionBps / 1e4, cal = ds.calendar.filter((d) => d >= from && d <= to);
  const sec = ds.securities.map((s) => ({ s, idx: new Map(s.bars.map((b, i) => [b.date, i])) }));
  let cash = initialCapital, costs = 0; const pos = new Map(), ledger = [], trades = [], curve = [], last = new Map();
  const mvShort = () => { let v = 0; for (const p of pos.values()) v += p.shares * (last.get(p.id) ?? p.entry); return v; };
  const cover = (p, px, date, reason) => {
    const fill = px * (1 + slip), gross = p.shares * fill, f = gross * fee; cash -= gross + f; costs += f + p.shares * px * slip;
    ledger.push({ date, id: p.id, side: 'BUY', shares: p.shares, price: fill, gross, fee: f, reason });
    p.trade.pnl = p.proceeds - gross - f - p.borrow; Object.assign(p.trade, { status: 'CLOSED', exitDate: date, exitReason: reason, heldSessions: p.sessions });
    pos.delete(p.id);
  };
  for (const date of cal) {
    const eqPrev = cash - mvShort();
    for (const p of [...pos.values()]) {
      const x = sec[p.k], i = x.idx.get(date); if (i === undefined) continue;
      const b = x.s.bars[i]; p.sessions++;
      const ref = last.get(p.id) ?? p.entry, fb = p.shares * ref * (cfg.borrowPa / 252); cash -= fb; p.borrow += fb; costs += fb;
      if (fin(b.dividend) && b.dividend > 0) { const d = p.shares * b.dividend; cash -= d; p.borrow += d; }
      if (!fin(b.open) || !fin(b.high) || !fin(b.low)) continue;
      if (b.high >= p.stop) { cover(p, Math.max(b.open, p.stop), date, b.open > p.stop ? 'STOP_GAP_OPEN' : 'STOP_DAY_HIGH'); continue; }
      const t = p.target; // Kauforder zum Vortageswert der Linie
      if (fin(t) && b.low <= t) { cover(p, Math.min(b.open, t), date, `TARGET_MA${cfg.targetMa}`); continue; }
    }
    for (const x of sec) { const i = x.idx.get(date); if (i !== undefined && fin(x.s.bars[i].close)) last.set(x.s.id, x.s.bars[i].close); }
    for (const p of pos.values()) { const x = sec[p.k], i = x.idx.get(date); if (i !== undefined) p.target = smaAt(x.s.bars, i, cfg.targetMa); }
    // Delisting / Datenende: zum letzten Schluss eindecken (bei Short ist der Ausfall ein Gewinn; konservativ letzter Kurs)
    for (const p of [...pos.values()]) { const t = sec[p.k].s.terminal; if (t && t.date === date) cover(p, last.get(p.id), date, 'TERMINAL'); }
    const sig = [];
    sec.forEach((x, k) => {
      const i = x.idx.get(date); if (i === undefined || pos.has(x.s.id)) return;
      if (x.s.terminal && x.s.terminal.date <= date) return;
      const st = psSetupAt(x.s.bars, i, cfg); if (!st || !eligibleAtPriorSession(x.s.bars, i, universe)) return;
      sig.push({ k, x, i, st });
    });
    sig.sort((a, b) => b.st.rise - a.st.rise || (a.x.s.id < b.x.s.id ? -1 : 1));
    for (const g of sig) {
      if (pos.size >= cfg.maxOpen) break;
      const b = g.x.s.bars[g.i], entry = b.close * (1 - slip), risk = g.st.stop - entry; if (!(risk > 0)) continue;
      let shares = Math.floor((eqPrev * cfg.riskFraction) / risk);
      shares = Math.min(shares, Math.floor((eqPrev * cfg.maxWeight) / entry), Math.floor((eqPrev * cfg.maxGrossShort - mvShort()) / entry));
      if (!(shares > 0)) continue;
      const gross = shares * entry, f = gross * fee; cash += gross - f; costs += f + shares * b.close * slip;
      ledger.push({ date, id: g.x.s.id, side: 'SELL', shares, price: entry, gross, fee: f, reason: 'PS_SHORT_FIRST_RED_DAY' });
      const trade = { id: g.x.s.id, entryDate: date, entry, stop: g.st.stop, rise: g.st.rise, large: g.st.large, shares, status: 'OPEN', simulatedResearchOnly: true };
      trades.push(trade);
      pos.set(g.x.s.id, { id: g.x.s.id, k: g.k, entry, stop: g.st.stop, shares, proceeds: gross - f, borrow: 0, sessions: 1, trade, target: smaAt(g.x.s.bars, g.i, cfg.targetMa) });
      last.set(g.x.s.id, b.close);
    }
    const mv = mvShort(); curve.push({ date, equity: cash - mv, exposure: (cash - mv) > 0 ? mv / (cash - mv) : null });
  }
  for (const p of trades) if (p.status === 'OPEN') { const q = pos.get(p.id); p.pnl = q ? q.proceeds - q.shares * (last.get(p.id) ?? q.entry) - q.borrow : 0; p.heldSessions = q?.sessions ?? null; }
  return { curve, ledger, trades, counts: { costs }, reconciliation: null };
}
