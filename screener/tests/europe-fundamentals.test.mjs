// Fundamentalfelder für Europa im Haupt-Screener (products/screener/producer/europe-fundamentals.mjs):
// dieselben Spalten wie US aus den Fiscal-Projektionen, Beträge und Bewertung in Euro, Lücken mit Grund.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rowFundamentals, FUND_COLUMNS } from '../../products/screener/producer/europe-fundamentals.mjs';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const EF = require('../../core/europe-fundamentals.js');
const Engine = require('../engine/engine.js');
const Adapters = require('../engine/adapters.js');
const Fields = require('../engine/fields.js');
const proj = (id) => JSON.parse(readFileSync(join(ROOT, 'core/tests/fixtures/europe-fundamentals', id + '.json'), 'utf8')); // Fixture, siehe README
const priceOf = (p) => p.fundamentals.valuation.marketCap.value / p.fundamentals.valuation.marketCap.shares;

test('SAP: KGV und Dividendenrendite wie die Projektion, Spalten wie US, keine erfundene Dividendenhistorie', () => {
  const p = proj('ref_SAP_DE_XETR');
  const r = rowFundamentals(p, { price: priceOf(p), date: '2026-06-15' }, EF.converter(null));
  assert.equal(r.reportingCurrency, 'EUR');
  assert.deepEqual(Object.keys(r.fund).sort(), [...FUND_COLUMNS].sort());
  assert.ok(Math.abs(r.fund.pe - p.geschaeftszahlen.kgv) < 0.05, 'KGV ' + r.fund.pe);
  assert.ok(Math.abs(r.fund.divYld - p.geschaeftszahlen.dividendenRendite) < 5e-4, 'Dividendenrendite ' + r.fund.divYld);
  for (const c of ['pioF', 'divGr', 'divYrs']) assert.equal(r.fund[c], null, c + ': keine Reihe über viele Jahre');
  const us = Fields.FIELDS.filter((f) => f.col && !f.europeOnly).map((f) => f.col);
  for (const c of FUND_COLUMNS) assert.ok(us.includes(c) || c === 'divYld', c + ' hat dieselbe Spalte wie US');
  assert.equal(Fields.field('dividendYield').europeOnly, true, 'Dividendenrendite ist heute nur für Europa befüllt');
});

test('Allianz (Versicherer): EV-Kennzahlen „für Banken und Versicherer nicht definiert“', () => {
  const p = proj('ref_ALV_DE_XETR');
  const r = rowFundamentals(p, { price: priceOf(p), date: '2026-06-15' }, EF.converter(null));
  for (const c of ['ev', 'evEbitda', 'evSales']) { assert.equal(r.fund[c], null); assert.equal(r.reasons[c], 'FIN_NA'); }
  assert.ok(r.fund.pe > 0 && r.fund.divYld > 0);
});

test('Dividende eines alten Geschäftsjahrs: keine Rendite, Grund in Worten', () => {
  const p = proj('ref_SAP_DE_XETR'), r = rowFundamentals(p, { price: priceOf(p), date: '2026-12-23' }, EF.converter(null));
  assert.equal(r.fund.divYld, null);
  assert.equal(r.reasons.divYld, 'DIVIDEND_PERIOD_STALE');
  const a = { schema: 'vu-screener-universe-1.0.0', asOf: '2026-12-23', cols: { s: ['NVDA'], n: ['NVIDIA'], ex: ['NASDAQ'], co: ['US'], cls: ['EQUITY_COMMON'], sec: [null], ipo: [null], idx: [null], price: [180], mcap: [4e12], pe: [50] } };
  Adapters.mergeEurope(a, { schema: 'vu-screener-europe-1', asOf: '2026-12-23', currency: { display: 'EUR' }, fundamentals: { withData: 1, convertedFromOther: 0, source: 'test' },
    rows: [{ securityId: 'ref_SAP_DE_XETR', ticker: 'SAP.DE', name: 'SAP SE', exchangeCountry: 'DE', price: 187, currency: 'EUR', fund: r.fund, fundReasons: r.reasons, reportingCurrency: 'EUR' }] });
  assert.equal(Engine.createDataset(a).text('dividendYield', 1), 'jüngste Dividende noch nicht in den Daten');
});

test('Ohne Euro-Kurs keine Bewertung; mit Projektion ohne Daten keine Zeile', () => {
  const p = proj('ref_SAP_DE_XETR');
  const r = rowFundamentals(p, null, EF.converter(null));
  assert.equal(r.fund.pe, null);
  assert.equal(r.fund.mcap, null);
  assert.ok(r.fund.revGrowth !== null, 'Geschäftszahlen ohne Kurs bleiben');
  assert.equal(rowFundamentals({ schema: 'falsch' }, null, EF.converter(null)), null);
});

test('mergeEurope übernimmt die Fundamentalwerte; Text in Euro, Lücke mit Grund', () => {
  const US_COLS = ['s', 'n', 'co', 'price', 'mcap', 'pe'];
  const cols = { s: ['NVDA'], n: ['NVIDIA'], ex: ['NASDAQ'], co: ['US'], cls: ['EQUITY_COMMON'], sec: [null], ipo: [null], idx: [null], price: [180], mcap: [4e12], pe: [50] };
  const a = { schema: 'vu-screener-universe-1.0.0', asOf: '2026-12-18', cols };
  const EU = { schema: 'vu-screener-europe-1', asOf: '2026-12-18', currency: { display: 'EUR' }, fundamentals: { withData: 2, convertedFromOther: 0, source: 'test' },
    rows: [
      { securityId: 'ref_SAP_DE_XETR', ticker: 'SAP.DE', name: 'SAP SE', exchangeCountry: 'DE', price: 187.2, currency: 'EUR', fund: { mcap: 2.2e11, pe: 26.6, divYld: 0.0125 }, reportingCurrency: 'EUR' },
      { securityId: 'ref_ZAL_DE_XETR', ticker: 'ZAL.DE', name: 'Zalando', exchangeCountry: 'DE', price: 20, currency: 'EUR', fund: { mcap: 5e9, pe: null, divYld: null }, fundReasons: { pe: 'LOSS', divYld: 'NO_DIVIDEND' }, reportingCurrency: 'EUR' }
    ] };
  Adapters.mergeEurope(a, EU);
  assert.deepEqual(a.cols.pe, [50, 26.6, null]);
  assert.deepEqual(a.cols.divYld, [null, 0.0125, null]);
  assert.deepEqual(US_COLS.map((c) => a.cols[c][0]), ['NVDA', 'NVIDIA', 'US', 180, 4e12, 50], 'US-Zeile unverändert');
  const ds = Engine.createDataset(a);
  assert.match(ds.text('marketCap', 1), /€/);
  assert.doesNotMatch(ds.text('marketCap', 0), /€/);
  assert.equal(ds.text('pe', 2), 'Verlust');
  assert.equal(ds.text('dividendYield', 2), 'keine Dividende gemeldet');
});
