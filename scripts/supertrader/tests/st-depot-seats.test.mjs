/* H3 (25.12.2026): Platz im Musterdepot = Position in portfolio.json, synthetische Daten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const F = createRequire(import.meta.url)('../../../supertrader/assets/st-flow.js');

test('H3: Platz zählt je Methode und Eintrag, nicht je laufender Regel', () => {
  const pf = { strategies: { A: { positions: [{ symbol: 'BOX', signalId: 'A:BOX:1' }] }, B: { positions: [{ symbol: 'ANF' }] } } }, d = F.depotOf(pf);
  assert.equal(F.inDepot(d, 'A', { id: 'A:BOX:1', symbol: 'BOX' }), true);
  assert.equal(F.inDepot(d, 'A', { id: 'A:BOX:2', symbol: 'BOX' }), false, 'anderer Eintrag derselben Aktie');
  assert.equal(F.inDepot(d, 'B', { id: 'B:ANF:9', symbol: 'ANF' }), true, 'ohne Kennung gilt das Kürzel');
  assert.equal(F.inDepot(d, 'A', { symbol: 'ANF' }), false, 'nur das Depot der eigenen Methode');
  assert.equal(F.inDepot(null, 'A', { symbol: 'BOX' }), false, 'ohne Depotstand keine Behauptung');
});
