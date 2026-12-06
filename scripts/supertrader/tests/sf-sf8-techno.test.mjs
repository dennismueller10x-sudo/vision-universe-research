// Supertrader Tageslauf: Auswahl und Marktlage als Quellregeln (product/techno-rules.mjs, detectors 1.2.0).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leadershipIndex, marketStates, technoGate, loadFundamentals, TECHNO_LIVE_RULES, TECHNO_LIVE_CONVENTIONS } from '../source-faithful/product/techno-rules.mjs';
import { DETECTORS, DETECTORS_VERSION } from '../source-faithful/product/detectors.mjs';
import { TECHNO_RULES, ENGINE_SPECS, TECHNO_CONVENTIONS } from '../source-faithful/research/run-st-diagnose.mjs';

const days = (n, from = '2025-01-01') => { const out = []; let d = Date.parse(from + 'T00:00:00Z'); while (out.length < n) { const w = new Date(d).getUTCDay(); if (w && w < 6) out.push(new Date(d).toISOString().slice(0, 10)); d += 864e5; } return out; };
const sec = (id, sic4, growth, n = 270) => { const ds = days(n); return { id, ticker: id, meta: { sic4 }, bars: ds.map((date, k) => ({ date, open: 10, high: 10, low: 10, close: 10 * (1 + growth) ** (k / (n - 1)), volume: 1e6 })) }; };

test('SF8-TECHNO-RULES: dieselben Regeln wie die Forschung (TECHNO_RULES, ENGINE_SPECS); Pocket Pivot und Weinstein ohne neue Auswahl', () => {
  assert.equal(DETECTORS_VERSION, 'sf8-detectors-1.2.0');
  const map = { SF_DARVAS_BOX: 'DARVAS', SF_MOKA_BUYABLE_GAP_UP: 'BUYABLE_GAP_UP', SF_KK_BREAKOUT: 'KK_BREAKOUT' };
  assert.deepEqual(Object.keys(TECHNO_LIVE_RULES).sort(), Object.keys(map).sort());
  for (const [live, key] of Object.entries(map)) {
    assert.deepEqual([...TECHNO_LIVE_RULES[live].rules], [...TECHNO_RULES[key].rules], key);
    assert.equal(TECHNO_LIVE_RULES[live].market, ENGINE_SPECS[key].market, key);
  }
  assert.equal(TECHNO_LIVE_CONVENTIONS.leaderPercentile, TECHNO_CONVENTIONS.leaderPercentile);
  assert.equal(TECHNO_LIVE_CONVENTIONS.groupPass, TECHNO_CONVENTIONS.groupLabel);
  for (const k of ['SF_MOKA_POCKET_PIVOT', 'SF_WEINSTEIN_INVESTOR', 'SF_MINERVINI_SEPA_VCP', 'SF_TURTLE_S2']) assert.equal(technoGate(k, {}).applies, false, k);
});

test('SF8-TECHNO-LEADER: Rang in der SIC3-Gruppe bis zum Vortag; kleine Gruppe und fehlende Branche sind unbekannt', () => {
  const s = [0.1, 0.5, 0.9, 0.2, 0.3, 0.7].map((g, k) => sec(`A${k}`, '7372', g));
  const small = [sec('B0', '2834', 0.5), sec('B1', '2834', 0.1)], none = sec('C0', null, 0.4);
  const asOf = s[0].bars.at(-1).date, L = leadershipIndex([...s, ...small, none], asOf);
  assert.equal(L.get('A2').status, 'RANKED'); assert.equal(L.get('A2').rank, 1); assert.equal(L.get('A2').percentileInGroup, 1);
  assert.equal(L.get('A0').percentileInGroup, 0); assert.equal(L.get('A0').group, 'SIC3:737');
  assert.equal(L.get('B0').status, 'GROUP_TOO_SMALL'); assert.equal(L.get('C0').status, 'UNKNOWN_MEMBERSHIP');
  // bis zum Vortag: ein Sprung am Stichtag aendert den Rang nicht
  const jump = s.map((x) => (x.id === 'A0' ? { ...x, bars: x.bars.map((b, k, a) => (k === a.length - 1 ? { ...b, close: b.close * 10 } : b)) } : x));
  assert.equal(leadershipIndex(jump, asOf).get('A0').rank, 6);
});

test('SF8-TECHNO-MARKET: SPY ueber steigender 200-Tage-Linie; Kullamaegi SMA10 > SMA20 steigend; ohne Stand am Stichtag aus', () => {
  const ds = days(260), up = ds.map((date, k) => ({ date, close: 100 + k })), down = ds.map((date, k) => ({ date, close: 400 - k }));
  const u = marketStates(up, ds.at(-1)), d = marketStates(down, ds.at(-1));
  assert.equal(u.status, 'KNOWN'); assert.equal(u.SPY_ABOVE_RISING_SMA200, true); assert.equal(u.KK_SMA10_SMA20_RISING, true);
  assert.equal(d.SPY_ABOVE_RISING_SMA200, false); assert.equal(d.KK_SMA10_SMA20_RISING, false);
  const stale = marketStates(up.slice(0, -1), ds.at(-1));
  assert.equal(stale.status, 'BENCHMARK_NOT_AT_ASOF'); assert.equal(stale.SPY_ABOVE_RISING_SMA200, false);
  assert.equal(marketStates(null, ds.at(-1)).status, 'BENCHMARK_NOT_AT_ASOF');
});

test('SF8-TECHNO-EARNINGS: SEC-Quartale (consumer) im Format der Forschung; EPS und Umsatz ueber Vorjahr; ohne Daten nicht erfuellt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf8-techno-')), cons = path.join(dir, './quant/data/sec/consumer') /* Pfad unter der Temp-Wurzel, keine Produktionsdaten */;
  fs.mkdirSync(cons, { recursive: true });
  const row = (fy, fp, end, v, filed) => [fy, fp, end, v, filed, 'acc', 0];
  fs.writeFileSync(path.join(cons, 'CIK0000000042.json'), JSON.stringify({ columns: ['fy', 'fp', 'end', 'v', 'filed', 'accn', 'derived'], quarterly: {
    eps_diluted: [row(2025, 'Q2', '2025-06-30', 1.0, '2025-08-01'), row(2026, 'Q2', '2026-06-30', 1.5, '2026-08-01')],
    revenue: [row(2025, 'Q2', '2025-06-30', 100, '2025-08-01'), row(2026, 'Q2', '2026-06-30', 90, '2026-08-01')],
  } }));
  const fund = loadFundamentals('42', { root: dir });
  assert.deepEqual(fund.eps[1], ['2026-06-30', 1.5, '2026-08-01', 0]);
  const mk = { status: 'KNOWN', SPY_ABOVE_RISING_SMA200: true, KK_SMA10_SMA20_RISING: true };
  const lead = { status: 'RANKED', group: 'SIC3:737', rank: 1, membersRanked: 6, percentileInGroup: 1 };
  const bgu = (f, asOf = '2026-09-01') => technoGate('SF_MOKA_BUYABLE_GAP_UP', { leadership: lead, market: mk, fund: f, asOf });
  assert.deepEqual(bgu(fund).failed, ['EARNINGS_NOT_GROWING'], 'Umsatz unter Vorjahr');
  fund.rev[1][1] = 120; assert.equal(bgu(fund).pass, true);
  assert.deepEqual(bgu(fund, '2026-08-01').failed, ['EARNINGS_NOT_GROWING'], 'am Meldetag noch nicht sichtbar: Vorquartal ohne Vorjahr');
  assert.deepEqual(bgu(null).failed, ['EARNINGS_NO_PIT_FUNDAMENTALS']);
  assert.equal(loadFundamentals(null, { root: dir }), null); assert.equal(loadFundamentals('7', { root: dir }), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('SF8-TECHNO-GATE: Marktlage zuerst, dann Auswahl; Darvas braucht Fuehrung, Gruppe und Gewinn; fail closed', () => {
  const mkOn = { status: 'KNOWN', SPY_ABOVE_RISING_SMA200: true, KK_SMA10_SMA20_RISING: true }, mkOff = { ...mkOn, SPY_ABOVE_RISING_SMA200: false, KK_SMA10_SMA20_RISING: false };
  const lead = (p) => ({ status: 'RANKED', group: 'SIC3:737', rank: 1, membersRanked: 6, percentileInGroup: p });
  assert.deepEqual(technoGate('SF_KK_BREAKOUT', { leadership: lead(0.9), market: mkOn }).failed, []);
  assert.deepEqual(technoGate('SF_KK_BREAKOUT', { leadership: lead(0.5), market: mkOff }).failed, ['MARKET_OFF', 'LEADER_NOT_TOP_QUINTILE']);
  assert.deepEqual(technoGate('SF_KK_BREAKOUT', { leadership: null, market: null }).failed, ['MARKET_UNKNOWN', 'LEADER_UNKNOWN_MEMBERSHIP']);
  const d = technoGate('SF_DARVAS_BOX', { leadership: lead(0.9), market: mkOn, groupTrend: { group: 'SIC3:737', label: 'ABOVE_FALLING_MA30W' }, fund: null, asOf: '2026-12-04' });
  assert.deepEqual(d.failed, ['GROUP_ABOVE_FALLING_MA30W', 'EARNINGS_NO_PIT_FUNDAMENTALS']);
  assert.ok(technoGate('SF_DARVAS_BOX', { leadership: lead(0.9), market: mkOn, groupTrend: null }).failed.includes('GROUP_UNKNOWN'), 'unbekannte Gruppe sperrt bei Darvas (wie die Forschung)');
});

test('SF8-TECHNO-PIPELINE: Golden-Reihen mit Regeln und ohne Branche/SPY/SEC: Darvas, BGU, KK fallen weg (fail closed), alle anderen gleich', async () => {
  const { runPipeline } = await import('../source-faithful/product/build-candidates.mjs');
  const { createCalendar } = await import('../source-faithful/product/eod-adapter.mjs');
  const { loadSf6Readiness } = await import('../source-faithful/product/candidate-contract.mjs');
  const { truncateReference } = await import('../source-faithful/product/price-parity.mjs'); const { referenceFromBars } = await import('./sf8-reference-fixture.mjs');
  const F = JSON.parse(fs.readFileSync(new URL('./fixtures/sf8-golden-bars.json', import.meta.url), 'utf8'));
  const secs = () => F.securities.map((x) => ({ id: x.id, ticker: x.ticker, terminal: null, meta: structuredClone(x.meta), bars: x.cols.d.map((d, k) => ({ date: d, open: x.cols.o[k], high: x.cols.h[k], low: x.cols.l[k], close: x.cols.c[k], volume: x.cols.v[k] })) }));
  const WEEKLY = new Map(F.securities.map((x) => [x.id, x.weekly.map(([date, close]) => ({ date, close }))]));
  const REF = new Map(secs().map((x) => [x.id, referenceFromBars(x)]));
  const run = (technoRules) => runPipeline({ securities: secs(), asOf: F.asOf, calendar: createCalendar(), continuity: { bySecurityId: new Map() }, weeklyOf: (id) => WEEKLY.get(id) ?? null, priceReferenceOf: (id) => truncateReference(REF.get(id) ?? null, F.asOf), readiness: loadSf6Readiness(), technoRules });
  const off = run(false), on = run(true);
  const by = (r) => Object.fromEntries(r.strategies.map((x) => [x.strategyId, x.counts]));
  const a = by(off), b = by(on);
  for (const k of Object.keys(a)) {
    if (TECHNO_LIVE_RULES[k]) { assert.equal(b[k].published, 0, k); if (a[k].detected) assert.ok(b[k].technoBlocked && Object.values(b[k].technoBlocked).reduce((x, y) => x + y, 0) === a[k].detected, `${k} ${JSON.stringify(b[k])}`); }
    else assert.deepEqual(b[k], a[k], k);
  }
  assert.ok(Object.keys(TECHNO_LIVE_RULES).some((k) => a[k].detected > 0), 'die Golden-Reihen enthalten Muster der betroffenen Methoden');
});
