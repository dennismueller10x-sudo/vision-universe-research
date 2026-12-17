/**
 * Supertrader – techno-fundamentale Quellregeln im Tageslauf (Owner 06.12.2026: manuelle Regelteile automatisieren).
 *
 * Bisher blieben Auswahl und Marktlage bei Darvas, Buyable Gap-Up und Kullamägi Breakout manuell
 * (MA-DAR-MANUAL-SUBSTITUTE, MA-MOKA-MANUAL-SUBSTITUTE, KK-SF-PRIORITY). Dieses Modul rechnet dieselben Regeln wie die
 * Forschung (research/run-st-diagnose.mjs TECHNO_RULES / ENGINE_SPECS, Läufe 46246006168, 46246029644, 46254085668,
 * 46254109792; Vorher/Nachher dort), mit den Daten des Tageslaufs:
 *  - LEADER   Rang in der eigenen Branche (SEC-SIC dreistellig) nach 252-Sitzungen-Veränderung bis zum Vortag, oberstes
 *             Fünftel (Perzentil ≥ 0,8); mindestens 5 gerankte Mitglieder, sonst unbekannt;
 *  - GROUP    Branchenindex über steigender 30-Wochen-Linie (product/group-trend.mjs, wie Weinstein);
 *  - EARNINGS EPS (verwässert) und Umsatz des letzten vor dem Stichtag gemeldeten Quartals über Vorjahresquartal
 *             (research/minervini-components.mjs#fundamentalEvidence auf quant/data/sec/consumer);
 *  - MARKET   SPY über steigender 200-Tage-Linie (Darvas DAR-SF-MARKET, BGU „bestätigter Aufwärtstrend“) bzw. bei
 *             Kullamägi SMA10 > SMA20, beide steigend (research/kk-breakout-fidelity.mjs#marketOn).
 * Fehlt eine Angabe, ist die Regel nicht erfüllt (fail closed, wie in der Forschung). Rein bis auf loadFundamentals.
 *
 * Pocket Pivot (C11) bleibt ohne Auswahlregel: dort schadete die Lesart „Führer + Gewinn“ im Vorher/Nachher (5,3 statt
 * 10,6 % p. a.); sie bleibt Evidenz. Weinstein hat seine Gruppenregel bereits (detectors 1.1.0).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fundamentalEvidence } from '../research/minervini-components.mjs';
import { marketOn as kkMarketOn } from '../research/kk-breakout-fidelity.mjs';

export const TECHNO_LIVE_VERSION = 'sf8-techno-rules-1.0.0';
export const TECHNO_LIVE_CONVENTIONS = Object.freeze({ leaderPercentile: 0.8, leaderLookback: 252, leaderMinMembers: 5, groupPass: 'ABOVE_RISING_MA30W', epsYoyAbove: 0, revenueYoyAbove: 0, sma200SlopeSessions: 20 });

/** Regeln je Strategie (Quelle in Klammern); Reihenfolge der Prüfung: Marktlage, dann Auswahl. ruleIds: Katalogregeln, die
 * ein bestandener Titel zusätzlich als erfüllt trägt (nur Regeln des Katalogs; Kullamägis Priorität und Marktfilter haben
 * keine eigene Katalogregel). */
export const TECHNO_LIVE_RULES = Object.freeze({
  SF_DARVAS_BOX: Object.freeze({ rules: Object.freeze(['LEADER', 'GROUP', 'EARNINGS']), market: 'SPY_ABOVE_RISING_SMA200', ruleIds: Object.freeze(['DAR-SF-SELECTION', 'DAR-SF-MARKET']), source: 'DAR-SF-SELECTION (stärkste Aktie einer wachsenden Branche mit steigender Gewinnkraft), DAR-SF-MARKET' }),
  SF_MOKA_BUYABLE_GAP_UP: Object.freeze({ rules: Object.freeze(['LEADER', 'EARNINGS']), market: 'SPY_ABOVE_RISING_SMA200', ruleIds: Object.freeze(['MOKA-SF-BGU-CONTEXT']), source: 'MOKA-MR-LEAD / MOKA-SF-BGU-CONTEXT (Führung, starke Fundamentaldaten), Kauf nur im bestätigten Aufwärtstrend' }),
  SF_KK_BREAKOUT: Object.freeze({ rules: Object.freeze(['LEADER']), market: 'KK_SMA10_SMA20_RISING', ruleIds: Object.freeze([]), source: 'KK-SF-PRIORITY (die stärksten Titel zuerst), Kullamägi-Marktfilter SMA10 > SMA20, beide steigend' }),
});

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const groupOf = (s) => { const sic = String(s.meta?.sic4 ?? ''); return /^\d{3,4}$/.test(sic) ? 'SIC3:' + sic.padStart(4, '0').slice(0, 3) : null; };

/**
 * Branchenführung am Stichtag: Veränderung über `lookback` Sitzungen bis zur letzten Sitzung VOR asOf (wie
 * context-evidence.mjs#industryLeadership), Rang in der SIC3-Gruppe absteigend, Perzentil 1 - k / (n - 1).
 * Rückgabe Map id -> { status, group, rank, membersRanked, percentileInGroup }.
 */
export function leadershipIndex(securities, asOf, { lookback = TECHNO_LIVE_CONVENTIONS.leaderLookback, minMembers = TECHNO_LIVE_CONVENTIONS.leaderMinMembers } = {}) {
  const byGroup = new Map(), out = new Map();
  for (const s of securities) {
    const g = groupOf(s); if (!g) { out.set(s.id, { status: 'UNKNOWN_MEMBERSHIP' }); continue; }
    const t = s.bars.findLastIndex((b) => b.date < asOf), a = t - lookback;
    const c1 = t >= 0 ? s.bars[t].close : NaN, c0 = a >= 0 ? s.bars[a].close : NaN;
    const ch = fin(c0) && fin(c1) && c0 > 0 ? c1 / c0 - 1 : null;
    (byGroup.get(g) || byGroup.set(g, []).get(g)).push([s.id, ch]);
  }
  for (const [g, rows] of byGroup) {
    const ranked = rows.filter(([, v]) => fin(v)).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
    for (const [id, v] of rows) {
      if (!fin(v)) { out.set(id, { status: 'INSUFFICIENT_HISTORY', group: g }); continue; }
      if (ranked.length < minMembers) { out.set(id, { status: 'GROUP_TOO_SMALL', group: g, membersRanked: ranked.length }); continue; }
      const k = ranked.findIndex(([x]) => x === id);
      out.set(id, { status: 'RANKED', group: g, rank: k + 1, membersRanked: ranked.length, percentileInGroup: 1 - k / (ranked.length - 1), change252: v });
    }
  }
  return out;
}

/** Marktlage am Stichtag aus SPY-Tagesschlüssen [{ date, close }] (Schluss des Signaltags). */
export function marketStates(benchDaily, asOf) {
  const bars = (benchDaily || []).filter((b) => b.date <= asOf && fin(b.close));
  const out = { asOf: bars.at(-1)?.date ?? null, SPY_ABOVE_RISING_SMA200: false, KK_SMA10_SMA20_RISING: false };
  if (!bars.length || bars.at(-1).date !== asOf) return { ...out, status: 'BENCHMARK_NOT_AT_ASOF' };
  const c = bars.map((b) => b.close), i = c.length - 1, n = 200, sl = TECHNO_LIVE_CONVENTIONS.sma200SlopeSessions;
  const sma = (e) => { if (e < n - 1) return null; let s = 0; for (let k = e - n + 1; k <= e; k++) s += c[k]; return s / n; };
  const m = sma(i), m0 = sma(i - sl);
  out.SPY_ABOVE_RISING_SMA200 = fin(m) && fin(m0) && c[i] > m && m > m0;
  out.KK_SMA10_SMA20_RISING = kkMarketOn(bars.map((b) => ({ date: b.date, open: b.close, high: b.close, low: b.close, close: b.close, volume: 0 }))).has(asOf);
  return { ...out, status: 'KNOWN' };
}

/**
 * Prüft die Regeln einer Strategie für einen Titel. ctx: { leadership, groupTrend, fund, market, asOf }.
 * Rückgabe { applies, pass, failed: [Code], evidence }.
 */
export function technoGate(strategyId, ctx) {
  const spec = TECHNO_LIVE_RULES[strategyId];
  if (!spec) return { applies: false, pass: true, failed: [], evidence: null };
  const failed = [], C = TECHNO_LIVE_CONVENTIONS, ev = { version: TECHNO_LIVE_VERSION, market: spec.market };
  const mk = ctx.market?.[spec.market] === true; ev.marketOn = mk;
  if (!mk) failed.push(ctx.market?.status === 'KNOWN' ? 'MARKET_OFF' : 'MARKET_UNKNOWN');
  const lead = ctx.leadership ?? null;
  if (spec.rules.includes('LEADER')) {
    ev.leader = lead ? { status: lead.status, group: lead.group ?? null, rank: lead.rank ?? null, membersRanked: lead.membersRanked ?? null, percentile: lead.percentileInGroup ?? null } : null;
    if (!(lead?.status === 'RANKED' && lead.percentileInGroup >= C.leaderPercentile)) failed.push(lead?.status === 'RANKED' ? 'LEADER_NOT_TOP_QUINTILE' : `LEADER_${lead?.status ?? 'UNKNOWN_MEMBERSHIP'}`);
  }
  if (spec.rules.includes('GROUP')) {
    const g = ctx.groupTrend ?? null; ev.group = g ? { group: g.group, label: g.label } : null;
    if (g?.label !== C.groupPass) failed.push(g?.label ? `GROUP_${g.label}` : 'GROUP_UNKNOWN');
  }
  if (spec.rules.includes('EARNINGS')) {
    const f = fundamentalEvidence(ctx.fund ?? null, ctx.asOf);
    ev.earnings = { status: f.status, epsYoy: f.eps?.latestYoy ?? null, revenueYoy: f.revenue?.latestYoy ?? null, quarterEnd: f.eps?.quarters?.[0]?.quarterEnd ?? null };
    const ok = f.status === 'EVIDENCE_ONLY' && fin(f.eps?.latestYoy) && f.eps.latestYoy > C.epsYoyAbove && fin(f.revenue?.latestYoy) && f.revenue.latestYoy > C.revenueYoyAbove;
    if (!ok) failed.push(f.status === 'EVIDENCE_ONLY' ? 'EARNINGS_NOT_GROWING' : `EARNINGS_${f.status}`);
  }
  return { applies: true, pass: failed.length === 0, failed, evidence: ev, ruleIds: spec.ruleIds };
}

/**
 * Quartalszahlen eines Emittenten aus quant/data/sec/consumer/CIK<10>.json in der Form von fundamentalEvidence:
 * { eps: [[quarterEnd, value, filed, derivedQ4]], rev: [...] }. Ohne Datei oder Reihe null (fail closed).
 */
export function loadFundamentals(cik, { root }) {
  if (!cik) return null;
  const p = path.join(root, 'quant/data/sec/consumer', `CIK${String(cik).replace(/\D/g, '').padStart(10, '0')}.json`);
  if (!fs.existsSync(p)) return null;
  const d = JSON.parse(fs.readFileSync(p, 'utf8')), cols = d.columns || [], q = d.quarterly || {};
  const ix = (n) => cols.indexOf(n), iEnd = ix('end'), iV = ix('v'), iF = ix('filed'), iD = ix('derived');
  if ([iEnd, iV, iF].some((x) => x < 0)) return null;
  const conv = (rows) => (rows || []).map((r) => [r[iEnd], r[iV], r[iF], iD >= 0 ? r[iD] : 0]);
  const fund = { eps: conv(q.eps_diluted), rev: conv(q.revenue) };
  return fund.eps.length || fund.rev.length ? fund : null;
}
