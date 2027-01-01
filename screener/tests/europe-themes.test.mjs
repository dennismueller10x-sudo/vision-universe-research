/* Der Screener führt die Themen auch für europäische Aktien (Owner 01.01.2027). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Adapters = createRequire(import.meta.url)('../engine/adapters.js');

test('mergeEurope übernimmt Themen; ohne Thema bleibt das Feld leer', () => {
  const a = { schema: 'vu-screener-universe-1.0.0', asOf: '2026-12-31', cols: { s: ['NVDA'], n: ['NVIDIA'], ex: ['NASDAQ'], co: ['US'], cls: ['EQUITY_COMMON'], sec: [null], ipo: [null], idx: [null], price: [180], th: [['ki']], thx: [['ki']] } };
  const row = (t, themes) => ({ securityId: 'ref_' + t + '_DE_XETR', ticker: t + '.DE', name: t, exchangeCountry: 'DE', price: 100, currency: 'EUR', themes });
  Adapters.mergeEurope(a, { schema: 'vu-screener-europe-1', asOf: '2026-12-31', currency: { display: 'EUR' }, rows: [row('RHM', ['defense-aerospace']), row('XYZ', [])] });
  assert.deepEqual(a.cols.th, [['ki'], ['defense-aerospace'], null]);
  assert.deepEqual(a.cols.thx, [['ki'], ['defense-aerospace'], null]);
});
