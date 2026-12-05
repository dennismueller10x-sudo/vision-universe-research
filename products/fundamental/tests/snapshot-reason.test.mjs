/* Bewertungsgrundlage: Grund fuer ein fehlendes KGV (nur Fixtures, keine Live-Daten). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../../../fundamental/engine/catalog.js');

const stock = (peReason, ni) => ({ fundamentals: { valuation: { available: true, pe: null, peReason }, latest: { ttm: { net_income: { v: ni } } } } });

test('KGV-Grund: Verlust statt „nicht berechenbar“, wenn Discover nur SOURCE_MISSING meldet', () => {
  assert.equal(C.snapshot(stock('SOURCE_MISSING', -1), null).reasons.pe, 'LOSS');
  assert.equal(C.snapshot(stock(undefined, -1), null).reasons.pe, 'LOSS');
});
test('KGV-Grund: andere Gründe von Discover bleiben', () => {
  assert.equal(C.snapshot(stock('NO_CURRENT_SHARE_COUNT', -1), null).reasons.pe, 'NO_CURRENT_SHARE_COUNT');
  assert.equal(C.snapshot(stock('SOURCE_MISSING', 1), null).reasons.pe, 'SOURCE_MISSING');
});
