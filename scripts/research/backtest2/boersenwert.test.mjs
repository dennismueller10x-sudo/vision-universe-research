// Geprüfter Börsenwert: bekannte Fehlerfälle auf künstlichen Meldungen. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, finalize } from './market.mjs';
import { checkedCap, domestic, shareScale } from './boersenwert.mjs';

const D = []; for (let d = Date.UTC(2011, 0, 3); D.length < 500; d += 864e5) { const x = new Date(d); if (x.getUTCDay() % 6) D.push(x.toISOString().slice(0, 10)); }
const row = (y, v) => [y, 'FY', `${y}-12-31`, v, `${y + 1}-02-20`, 'a' + y, 0], q = [[2011, 'Q1', '2011-03-31', 1, '2011-05-01', 'q', 0]];
const b = (shares, { eps = 2, ni = 2e8, quarterly = { revenue: q }, prior = 1e8 } = {}) => ({ annual: { shares_outstanding: [row(2010, prior), row(2011, shares)], ...(eps ? { net_income: [row(2010, 1.9e8), row(2011, ni)], eps_diluted: [row(2010, 1.9), row(2011, eps)] } : {}) }, quarterly });
const m = allocate(D, ['ref_A']), T = D.length, p = new Float64Array(T).fill(50);
const load = (vol) => { const x = allocate(D, ['ref_A']); setSecurity(x, 0, { o: p, h: p, l: p, c: p, v: new Float64Array(T).fill(vol), rc: p }); return finalize(x, Float64Array.from(D, () => 100)); };
const t = D.findIndex((d) => d > '2012-03-01');

test('Richtige Aktienzahl bleibt, tausendfach falsche wird berichtigt, widersprüchliche fällt weg', () => {
  const k = load(2e6); assert.equal(checkedCap(k, 0, t, b(1e8)).cap, 5e9); assert.deepEqual(checkedCap(k, 0, t, b(1e11)), { cap: 5e9, grund: 'BERICHTIGT' }); assert.deepEqual(checkedCap(k, 0, t, b(1e5)), { cap: 5e9, grund: 'BERICHTIGT' });
  assert.deepEqual(checkedCap(k, 0, t, b(5e9 * 2)), { cap: null, grund: 'AKTIENZAHL' }); assert.equal(shareScale(b(3e8), '2012-03-01'), 1); // dreifach: kann eine Kapitalerhöhung sein
  assert.equal(shareScale(b(1e11, { eps: null }), '2012-03-01'), 1000); assert.equal(shareScale(b(1.2e8, { eps: null }), '2012-03-01'), 1);
});
test('Nur was eingereicht war: vor der Meldung gilt die alte Aktienzahl', () => { assert.equal(shareScale(b(1e11), '2012-02-19'), 1); assert.equal(shareScale(b(1e11), '2012-02-20'), 1000); });
test('Auslandsfirma ohne Quartalsberichte und Werte ohne Umsatz zählen nicht', () => {
  const k = load(2e6); assert.equal(domestic(b(1e8, { quarterly: { revenue: [[2011, 'Q4', '2011-12-31', 1, '2012-02-20', 'q', 0]] } })), false);
  assert.equal(checkedCap(k, 0, t, b(1e8, { quarterly: { revenue: [] } })).grund, 'AUSLAND'); assert.equal(checkedCap(load(100), 0, t, b(1e8)).grund, 'UMSATZ'); assert.equal(checkedCap(k, 0, t, null).grund, 'FEHLT');
});
