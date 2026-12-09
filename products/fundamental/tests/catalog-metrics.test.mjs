// Fundamental-Katalog: neue Kennzahlen (06.12.2026) an synthetischen Buechern, ohne Live-Daten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../fundamental/engine/catalog.js');

/* 06.12.2026: Liquiditaet, Zinsdeckung, Qualitaetswerte, Dividende und Branchenkennzahlen. */
function synthBook(sic4, rows) {
  const units = {}, annual = {};
  for (const [m, vals] of Object.entries(rows)) {
    units[m] = m.endsWith('_per_share') ? 'USD/shares' : m.includes('shares') ? 'shares' : 'USD';
    annual[m] = Object.entries(vals).map(([fy, v]) => [Number(fy), fy + '-12-31', v, 0, 0]);
  }
  return C.fromHistory({ schema: 'vu-fundamental-history-1.0.0', cik: '0000000001', asOf: '2026-12-01', sic4, units, annual, filings: [['0000000001-26-000001', '2026-02-01']] }, null);
}
const IND = { revenue: { 2024: 1000, 2025: 1200 }, gross_profit: { 2024: 400, 2025: 500 }, cost_of_revenue: { 2024: 600, 2025: 700 },
  operating_income: { 2024: 150, 2025: 200 }, interest_expense: { 2024: 20, 2025: 25 }, net_income: { 2024: 100, 2025: 140 },
  operating_cash_flow: { 2024: 120, 2025: 180 }, total_assets: { 2024: 2000, 2025: 2100 }, long_term_debt: { 2024: 500, 2025: 450 },
  current_assets: { 2024: 600, 2025: 700 }, current_liabilities: { 2024: 400, 2025: 400 }, inventory: { 2024: 100, 2025: 140 },
  receivables: { 2024: 90, 2025: 120 }, retained_earnings: { 2024: 300, 2025: 400 }, stockholders_equity: { 2024: 900, 2025: 1000 },
  total_liabilities: { 2024: 1100, 2025: 1100 }, diluted_weighted_average_shares: { 2024: 100, 2025: 99 },
  dividends_paid: { 2024: 40, 2025: 45 }, share_repurchases: { 2024: 10, 2025: 20 }, free_cash_flow: { 2024: 100, 2025: 130 } };

test('Neue Bilanzkennzahlen: Liquiditaetsgrad, Zinsdeckung, Lager- und Forderungsdauer, Altman, Piotroski', () => {
  const b = synthBook('3571', IND), cur = (id) => C.current(b, C.BY_ID[id], { snap: {} }).v;
  assert.equal(cur('current_ratio'), 700 / 400);
  assert.equal(cur('quick_ratio'), (700 - 140) / 400);
  assert.equal(cur('interest_coverage'), 200 / 25);
  assert.equal(cur('days_inventory'), 140 / 700 * 365);
  assert.equal(cur('days_receivables'), 120 / 1200 * 365);
  assert.ok(Math.abs(cur('altman_z') - (6.56 * 300 / 2100 + 3.26 * 400 / 2100 + 6.72 * 200 / 2100 + 1.05 * 1000 / 1100)) < 1e-12);
  assert.equal(cur('piotroski_f'), 9);
  assert.equal(cur('shareholder_payout'), (45 + 20) / 130);
  assert.equal(C.fmt(C.BY_ID.piotroski_f, 9), '9 von 9');
  assert.equal(C.fmt(C.BY_ID.days_inventory, 73), '73 Tage');
});

test('Ohne Eingabe kein Wert: fehlende Vorraete ergeben keine Lagerdauer und keine 0', () => {
  const rows = { ...IND }; delete rows.inventory;
  const b = synthBook('7372', rows);
  assert.equal(C.current(b, C.BY_ID.days_inventory, { snap: {} }).v, null);
  assert.equal(C.current(b, C.BY_ID.quick_ratio, { snap: {} }).v, null);
});

test('Banken und Versicherer: Industriekennzahlen mit Grund, eigene Branchenkennzahlen nur dort', () => {
  const bank = synthBook('6021', { ...IND, net_interest_income: { 2025: 800 }, noninterest_income: { 2025: 200 }, noninterest_expense: { 2025: 550 }, loans_and_leases_net: { 2025: 9000 }, deposits: { 2025: 10000 } });
  for (const id of ['current_ratio', 'interest_coverage', 'altman_z', 'piotroski_f', 'shareholder_payout']) {
    const c = C.current(bank, C.BY_ID[id], { snap: {} });
    assert.equal(c.v, null, id); assert.equal(C.reason(c.reason), 'für Banken und Versicherer nicht definiert', id);
  }
  assert.equal(C.current(bank, C.BY_ID.efficiency_ratio, { snap: {} }).v, 550 / 1000);
  assert.equal(C.current(bank, C.BY_ID.loan_deposit_ratio, { snap: {} }).v, 0.9);
  const ids = C.catalogFor(bank, { snap: {} }).map((x) => x.def.id);
  assert.ok(ids.includes('efficiency_ratio') && !ids.includes('loss_ratio') && !ids.includes('ffo_estimate'));
  const tech = C.catalogFor(synthBook('3571', IND), { snap: {} }).map((x) => x.def.id);
  assert.ok(!tech.includes('efficiency_ratio') && !tech.includes('ffo_estimate'));
  const reit = synthBook('6798', { net_income: { 2025: 100 }, depreciation_and_amortization: { 2025: 60 }, diluted_weighted_average_shares: { 2025: 40 } });
  assert.equal(C.current(reit, C.BY_ID.ffo_estimate, { snap: {} }).v, 160);
  assert.equal(C.current(reit, C.BY_ID.ffo_per_share, { snap: {} }).v, 4);
  assert.match(C.BY_ID.ffo_estimate.label, /geschätzt/);
});

test('Dividende: Wachstum je Aktie, Jahre mit Erhoehung ueber einen Split hinweg', () => {
  // 4:1-Split zwischen 2020 und 2021: beschlossene Dividende 2,40 -> 0,68 ist eine Erhoehung (2,40 / 4 = 0,60).
  const shares = { 2018: 100, 2019: 100, 2020: 100, 2021: 400, 2022: 400, 2023: 400 };
  const b = synthBook('3571', { diluted_weighted_average_shares: shares, shares_outstanding: shares, eps_diluted: { 2018: 4, 2019: 4.4, 2020: 4.8, 2021: 1.3, 2022: 1.4, 2023: 1.5 },
    net_income: { 2018: 400, 2019: 440, 2020: 480, 2021: 520, 2022: 560, 2023: 600 },
    dividends_declared_per_share: { 2018: 2.0, 2019: 2.2, 2020: 2.4, 2021: 0.68, 2022: 0.7, 2023: 0.7 } });
  assert.ok(b.splits.length, 'Split erkannt');
  const st = C.seriesOf(b, C.BY_ID.dividend_streak, 'annual');
  assert.deepEqual(st.map((r) => r.v), [0, 1, 2, 3, 4, 0]);
  const g = C.seriesOf(b, C.BY_ID.dividend_growth, 'annual');
  assert.equal(g.find((r) => r.fy === 2021).reason, 'SPLIT');
  assert.ok(Math.abs(g.find((r) => r.fy === 2022).v - (0.7 / 0.68 - 1)) < 1e-12);
});
