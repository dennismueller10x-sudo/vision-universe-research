// Die SEC-Schicht addiert Quartale ueber einen Aktiensplit hinweg; die Historie uebernimmt deshalb den geprueften Wert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkedEpsTtm } from '../producer/build-history.mjs';

test('Gewinn je Aktie (12 Monate): nur der gegen Splits gepruefte Wert aus Discover, sonst leer', () => {
  const p = () => ({ ttm: { eps_diluted: [168.21, '2026-09-30', 'FY2026Q3', 'TTM'], revenue: [5, '2026-09-30', 'FY2026Q3', 'TTM'] } });
  const doc = (eps) => ({ latest: { ttm: { eps_diluted: eps } } });
  assert.deepEqual(checkedEpsTtm(p(), doc({ v: 9.42, end: '2026-09-30' })).ttm.eps_diluted, [9.42, '2026-09-30', 'FY2026Q3', 'TTM']);
  for (const f of [doc(undefined), doc({ v: 9.42, end: '2026-06-30' }), null]) {
    const out = checkedEpsTtm(p(), f);
    assert.equal(out.ttm.eps_diluted, undefined);
    assert.equal(out.ttm.revenue[0], 5);
  }
});
