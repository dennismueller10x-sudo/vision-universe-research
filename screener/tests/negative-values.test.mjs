import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { negativeValues, marginValues, grossMarginEstimates, ebitdaEstimate, bankOrInsurer, lender } from '../../products/screener/producer/build-universe.mjs';
const require = createRequire(import.meta.url);
const Query = require('../engine/query.js');
const Engine = require('../engine/engine.js');

// Owner 05.12.2026: nie ein leeres Feld ohne Erklaerung, aber auch nie ein Minus oder eine 0 als Ersatz.
// Eine leere Spalte bekommt in nv entweder nur den Grund (wert null) oder eine positive, markierte Naeherung.
const base = { pe: null, evEbitda: null, pFcf: null, pb: null, debtToEquity: null, netDebtEbitda: null, cashConversion: null, peg: null, eps: -2, sec: 'tech' };
const triples = (nv) => Object.fromEntries((nv || []).reduce((a, v, i) => (i % 3 ? a : a.concat([[v, [nv[i + 1], nv[i + 2]]]])), []));
const x0 = { price: 50, mcap: 5e9, ev: 6e9, equity: -1e9, totalDebt: 2e9, cash: 1e9, ebitda: -3e8, ebitdaEst: null, fcfTtm: -2e8, ni: -4e8, ocf: 1e8, epsCagr3: null, revTtm: 1e9 };

test('Negativer Nenner: nur der Grund, keine Zahl', () => {
  assert.deepEqual(triples(negativeValues(base, x0)), { pe: [null, 'LOSS'], pFcf: [null, 'NEG_FCF'], pb: [null, 'NEG_EQUITY'], debtToEquity: [null, 'NEG_EQUITY'],
    cashConversion: [null, 'LOSS'], evEbitda: [null, 'NEG_EBITDA'], netDebtEbitda: [null, 'NEG_EBITDA'], peg: [null, 'LOSS'] });
  const full = { ...base, eps: 2, pe: 25, evEbitda: 20, pFcf: 25, pb: 5, debtToEquity: 2, netDebtEbitda: 3.3, cashConversion: 1.25, peg: 2.5 };
  assert.equal(negativeValues(full, { ...x0, equity: 1e9, ebitda: 3e8, fcfTtm: 2e8, ni: 4e8, ocf: 5e8, epsCagr3: 0.1 }), null);
  assert.deepEqual(negativeValues({ ...base, eps: 2, pe: 25 }, { price: 50, mcap: null, ev: null, equity: null, totalDebt: null, cash: null, ebitda: null, fcfTtm: null, ni: null, ocf: null, epsCagr3: -0.05, revTtm: null }), ['peg', null, 'EPS_SHRINK']);
});

test('Ohne gemeldete Schulden: Grund statt 0; EV mit Schulden 0 als geschaetzt; nicht bei Banken', () => {
  const row = { ...base, eps: 1, pe: 50, totalDebt: null, netCash: null, ev: null, evSales: null };
  const x = { price: 50, mcap: 300e9, ev: null, equity: 6e9, totalDebt: null, cash: 7e9, ebitda: 1e9, fcfTtm: 2e9, ni: 1.5e9, ocf: 2.1e9, epsCagr3: 0.5, revTtm: 4e9 };
  assert.deepEqual(triples(negativeValues(row, x)), { totalDebt: [null, 'NO_DEBT_REPORTED'], netCash: [7e9, 'EST_NO_DEBT'], ev: [293e9, 'EST_NO_DEBT'], debtToEquity: [null, 'NO_DEBT_REPORTED'],
    evSales: [73.25, 'EST_NO_DEBT'], evEbitda: [293, 'EST_NO_DEBT'], netDebtEbitda: [-7, 'EST_NO_DEBT'] });
  assert.equal(negativeValues(row, { ...x, cash: null }), null, 'ohne Bilanz keine Schaetzung');
  assert.equal(negativeValues({ ...row, sec: 'fin' }, x), null, 'Banken: kein EV');
});

test('Banken und Versicherer: EV und EV-Verhaeltnisse nur mit Grund; PEG ohne Wachstum mit Grund', () => {
  assert.equal(bankOrInsurer('6021'), true); assert.equal(bankOrInsurer('6331'), true); assert.equal(bankOrInsurer('6282'), false); assert.equal(bankOrInsurer(null), false);
  const row = { ...base, sec: 'fin', eps: 5, pe: 12, peg: null, ev: null, evSales: null, evEbitda: null, netDebtEbitda: null };
  assert.deepEqual(triples(negativeValues(row, { finNa: true, price: 60, mcap: 1e11, ev: null, equity: 5e10, totalDebt: 3e11, cash: 2e11, ebitda: null, fcfTtm: null, ni: 1e10, ocf: null, epsCagr3: null, revTtm: 1e11 })),
    { peg: [null, 'NO_EPS_GROWTH'], ev: [null, 'FIN_NA'], evSales: [null, 'FIN_NA'], evEbitda: [null, 'FIN_NA'], netDebtEbitda: [null, 'FIN_NA'] });
});

test('Anzeige: Wert, Naeherung mit Grund oder nur Grund; Filter sehen nichts davon', () => {
  const ds = Engine.createDataset({ schema: 'vu-screener-universe-1.0.0', cols: {
    s: ['AAA', 'BBB', 'CCC'], n: ['A', 'B', 'C'], co: ['US', 'US', 'US'], ipo: [null, null, null], vq: ['OK', 'OK', 'FOREIGN_FILER'],
    mcap: [1e9, 1e9, null], pe: [12, null, null], evEbitda: [8, null, null], ev: [9e9, null, null], totalDebt: [1e9, null, null], revenue: [1e9, null, null],
    nv: [null, ['pe', null, 'LOSS', 'evEbitda', null, 'EST_NO_DEBT+NEG_EBITDA', 'ev', 2.93e11, 'EST_NO_DEBT', 'totalDebt', null, 'NO_DEBT_REPORTED'], null]
  } });
  assert.equal(ds.text('pe', 0), '12,0');
  assert.equal(ds.text('pe', 1), 'Verlust');
  assert.equal(ds.text('evEbitda', 1), 'geschätzt, keine Schulden gemeldet; EBITDA negativ');
  assert.equal(ds.text('totalDebt', 1), 'keine Schulden gemeldet');
  assert.match(ds.text('enterpriseValue', 1), /^293\u00a0Mrd\.\u00a0\$ \(geschätzt, keine Schulden gemeldet\)$/);
  assert.equal(ds.text('pe', 2), 'zurückgehalten: ausländischer Emittent');
  assert.equal(ds.text('revenue', 2), 'keine SEC-Fundamentaldaten');
  assert.equal(ds.text('cash', 0), 'nicht in den SEC-Meldungen');
  const q = Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters: [{ id: 'f1', field: 'pe', op: 'lt', value: 15 }] }] });
  assert.deepEqual(Engine.evaluate(ds, q).indices.map((i) => ds.symbol(i)), ['AAA']);
});

test('Margen: kleiner Umsatz mit Zahl, Extremwert und Bilanzgeschaeft nur mit Grund; Naeherungen', () => {
  const f = (annual, omitted = {}) => ({ latest: { annual: Object.fromEntries(Object.entries(annual).map(([k, v]) => [k, { v }])), omitted } });
  const row = { grossMargin: null, opMargin: null, netMargin: null, fcfMargin: null, sec: 'health' };
  assert.deepEqual(marginValues(row, f({ revenue: 10e6, net_income: -2e6 }, { netMargin: { reason: 'REVENUE_TOO_SMALL' } })), ['netMargin', -0.2, 'SMALL_REVENUE']);
  assert.deepEqual(marginValues(row, f({ revenue: 10e6, net_income: -40e6 }, { netMargin: { reason: 'REVENUE_TOO_SMALL' } })), ['netMargin', null, 'SMALL_REVENUE']);
  assert.deepEqual(marginValues(row, f({ revenue: 1e9, free_cash_flow: 3e8 }, { fcfMargin: { reason: 'NOT_APPLICABLE_FINANCIAL' } })), ['fcfMargin', null, 'FINANCIAL']);
  assert.deepEqual(marginValues(row, f({ revenue: 1e9, pretax_income: 3e8, ebitda: 4e8, depreciation_and_amortization: 5e7 })), ['opMargin', 0.35, 'EST_EBIT_FROM_PRETAX']);
  assert.deepEqual(marginValues({ ...row, sec: 'fin' }, f({ revenue: 1e9, pretax_income: 3e8 })), []);
  const cols = { sic2: ['28', '28', '28', '28', '28', '28', '73'], grossMargin: [0.5, 0.6, 0.7, 0.8, 0.9, null, null], nv: [null, null, null, null, null, null, null] };
  assert.equal(grossMarginEstimates(cols, [5, 6]), 1, 'nur mit mind. 5 Branchenwerten');
  assert.deepEqual(cols.nv[5], ['grossMargin', 0.7, 'EST_INDUSTRY_MEDIAN']);
});

test('EBITDA ohne Abschreibungen: Quartale hochgerechnet, sonst EBIT; negativ nur als Grund', () => {
  const f = { latest: { ttm: { operating_income: { v: -71.5e6, through: 'FY2027Q3' } }, annual: {} } };
  const consumer = { quarterly: { depreciation_and_amortization: [[2026, 'Q3', '', 20.6e6], [2027, 'Q2', '', 25.7e6], [2027, 'Q3', '', 27.2e6]] } };
  const e = ebitdaEstimate(f, consumer);
  assert.equal(e.est, 'EST_EBITDA_DA_QUARTERS');
  assert.ok(Math.abs(e.v - (-71.5e6 + (25.7e6 + 27.2e6) * 2)) < 1, 'nur Quartale im TTM-Fenster, auf vier hochgerechnet');
  assert.deepEqual(ebitdaEstimate(f, null), { v: -71.5e6, est: 'EST_EBITDA_EBIT' });
  const row = { ...base, eps: 1, pe: 50 };
  assert.deepEqual(triples(negativeValues(row, { ...x0, equity: 5e9, ebitda: null, ebitdaEst: e, fcfTtm: 1e9, ni: 1e9 })).evEbitda, [round(6e9 / e.v), 'EST_EBITDA_DA_QUARTERS']);
  assert.deepEqual(triples(negativeValues(row, { ...x0, equity: 5e9, ebitda: null, ebitdaEst: { v: -1e8, est: 'EST_EBITDA_EBIT' }, fcfTtm: 1e9, ni: 1e9 })).evEbitda, [null, 'NEG_EBITDA']);
});
const round = (v) => Number(v.toPrecision(5));

test('Kreditgeber und Broker: EV/EBITDA nur mit Grund', () => {
  assert.equal(lender('6199'), true); assert.equal(lender('6211'), true); assert.equal(lender('6282'), false);
  const row = { ...base, eps: 1, pe: 20, peg: 1, evEbitda: null, netDebtEbitda: null };
  assert.deepEqual(triples(negativeValues(row, { lender: true, price: 20, mcap: 1e9, ev: 2e9, equity: 5e8, totalDebt: 1.5e9, cash: 5e8, ebitda: null, fcfTtm: null, ni: 5e7, ocf: null, epsCagr3: 0.2, revTtm: 1e9 })),
    { evEbitda: [null, 'LENDER_NA'], netDebtEbitda: [null, 'LENDER_NA'] });
});
