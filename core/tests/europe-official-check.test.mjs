// Abgleich der Europa-Geschaeftszahlen mit dem amtlichen Jahresbericht: reine Vergleichsregeln.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../europe-official-check.js');

const FACTS = { Revenue: 1000e6, ProfitLossFromOperatingActivities: 120e6, ProfitLoss: 75e6, ProfitLossAttributableToOwnersOfParent: 70e6, ProfitLossAttributableToNoncontrollingInterests: 5e6, DilutedEarningsLossPerShare: 1.4, Assets: 2000e6, EquityAttributableToOwnersOfParent: 800e6, CashFlowsFromUsedInOperatingActivities: 150e6 };
const VALUES = { revenue: 1000e6, operating_income: 120e6, net_income: 70e6, eps_diluted: 1.4, total_assets: 2000e6, stockholders_equity: 800e6, operating_cash_flow: 150e6 };
const provider = (v = {}, { template = 'Standard', prior = {}, end = '2025-12-31', currency = 'EUR' } = {}) => {
  const all = { ...VALUES, ...v }, annual = {}, tracks = {};
  for (const [m, x] of Object.entries(all)) if (x !== null) { annual[m] = { v: x, end }; tracks[m] = [{ fy: 2024, end: '2024-12-31', v: prior[m] ?? VALUES[m] }, { fy: 2025, end, v: x }]; }
  return { ticker: 'X.DE', fetch: { reportingTemplate: template, currency }, fundamentals: { available: true, units: Object.fromEntries(Object.keys(annual).map((m) => [m, m === 'eps_diluted' ? currency + '/shares' : currency])), latestFiscalYear: 2025, latest: { fiscalYear: 2025, annual }, journey: { tracks } } };
};
const entry = (facts = {}, { other, prior = {} } = {}) => ({ lei: 'L', package: { source: 'T', url: 'u', filed: '2026-03-01', sha256: 's', currency: 'EUR', years: { '2025-12-31': { start: '2025-01-01', facts: { ...FACTS, ...facts }, ...(other ? { other } : {}) }, '2024-12-31': { start: '2024-01-01', facts: { ...FACTS, ...prior } } } } });
const latest = (p, e, m, x) => C.checkRecord(p, e, x).results.find((r) => r.metric === m && !r.prior);

test('gleiche Zahlen stimmen, Rundung bis 1 % zaehlt nicht als Abweichung', () => {
  const r = C.checkRecord(provider({ revenue: 1008e6 }), entry());
  assert.equal(r.status, 'CHECKED'); assert.ok(r.results.every((x) => x.status === 'MATCH'));
});
test('klare Abweichung bei eindeutigem Faktum: amtlicher Wert mit Tag', () => {
  const r = latest(provider({ net_income: 170e6 }), entry(), 'net_income');
  assert.deepEqual([r.status, r.official, r.tag], ['CORRECT', 70e6, 'ifrs-full:ProfitLossAttributableToOwnersOfParent']);
  assert.equal(latest(provider({ total_assets: null }), entry(), 'total_assets').status, 'FILL');
});
test('andere belegte Abgrenzung ist kein Fehler', () => {
  assert.equal(latest(provider({ revenue: 1040e6 }), entry({ OtherIncome: 40e6 }), 'revenue').reading, 'OTHER_INCOME');
  assert.equal(latest(provider({ net_income: 100e6 }), entry({ ProfitLossFromDiscontinuedOperations: -30e6 }), 'net_income').reading, 'CONTINUING');
  assert.equal(latest(provider({ revenue: 880e6 }), entry({}, { other: { 'ext:NetRevenueAfterExcise': 880e6 } }), 'revenue').status, 'DEFINITION');
  assert.equal(latest(provider({ operating_income: 128e6 }), entry(), 'operating_income').reading, 'OPERATING_SCOPE');
  assert.equal(latest(provider({ net_income: 64e6, eps_diluted: null }, { template: 'Financials' }), entry(), 'net_income').reading, 'COMMON_ONLY');
  assert.equal(latest(provider({ net_income: 64e6 }), entry(), 'net_income').status, 'CORRECT');
  assert.equal(latest(provider({ operating_income: 50e6 }), entry({ GainsLossesOnFairValueAdjustmentInvestmentProperty: 70e6 }), 'operating_income').reading, 'BEFORE_REVALUATION');
  const bank = latest(provider({ revenue: 400e6 }, { template: 'Financials' }), entry(), 'revenue');
  assert.deepEqual([bank.status, bank.reading], ['DEFINITION', 'SECTOR']);
});
test('aufgegebene Bereiche: Massstab ist der fortgefuehrte Gewinn, sobald die Abbildung ihn fuehrt', () => {
  const e = entry({ ProfitLossFromDiscontinuedOperations: -166e6, ProfitLossFromContinuingOperationsAttributableToOwnersOfParent: 236e6, DilutedEarningsLossPerShareFromContinuingOperations: 4.7 });
  const p = provider({ net_income: 400e6 }); p.fetch.mapping = 'fiscal-fundamentals-1.2.0';
  const r = latest(p, e, 'net_income'); assert.deepEqual([r.status, r.official, r.basis], ['CORRECT', 236e6, 'CONTINUING']);
  assert.equal(latest(p, e, 'eps_diluted').official, 4.7);
  p.fetch.mapping = 'fiscal-fundamentals-1.1.0'; assert.equal(latest(p, e, 'net_income').official, 70e6);
});
test('Aktiensplit: gleicher Faktor in beiden Jahren bei stimmendem Gewinn', () => {
  assert.equal(latest(provider({ eps_diluted: 0.7 }, { prior: { eps_diluted: 0.7 } }), entry(), 'eps_diluted').reading, 'SHARE_BASIS');
  assert.equal(latest(provider({ eps_diluted: 0.7 }), entry(), 'eps_diluted').status, 'CORRECT');
});
test('angepasstes Vorjahr allein ist kein Fehler', () => {
  const r = C.checkRecord(provider(), entry({}, { prior: { Revenue: 900e6 } })).results.find((x) => x.metric === 'revenue' && x.prior);
  assert.equal(r.reading, 'RESTATED');
});
test('Eigenkapital ohne ausgewiesene Zeile widerlegt nur grobe Abweichungen', () => {
  const e = entry({ EquityAttributableToOwnersOfParent: undefined, Equity: 850e6, NoncontrollingInterests: 50e6 });
  assert.notEqual(latest(provider({ stockholders_equity: 700e6 }), e, 'stockholders_equity')?.status, 'CORRECT');
  assert.equal(latest(provider({ stockholders_equity: 1000e6 }), e, 'stockholders_equity').status, 'CORRECT');
});
test('andere Periode, Waehrung oder anderer amtlicher Abschluss: kein Vergleich', () => {
  assert.equal(C.checkRecord(provider({}, { end: '2025-09-30' }), entry()).status, 'OTHER_PERIOD');
  assert.equal(C.checkRecord(provider({}, { currency: 'USD' }), entry()).status, 'OTHER_CURRENCY');
  assert.equal(C.checkRecord(provider({ revenue: 5 }), entry(), { reason: 'US-GAAP' }).status, 'OTHER_STATEMENT');
  assert.equal(C.checkRecord(provider(), null).status, 'NO_REPORT');
});
