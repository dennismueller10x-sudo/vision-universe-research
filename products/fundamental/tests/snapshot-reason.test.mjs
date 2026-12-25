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
test('Unternehmenswert ohne gemeldete Schulden: Grund „keine Schulden gemeldet“', () => {
  const s = C.snapshot(stock('SOURCE_MISSING', 1), { totalDebt: null, ev: null, evSales: null, evEbitda: null, pb: 2 });
  for (const k of ['ev', 'evSales', 'evEbitda']) assert.equal(C.reason(s.reasons[k]), 'keine Schulden gemeldet');
  assert.equal(s.reasons.pb, undefined);
  const t = C.snapshot(stock('SOURCE_MISSING', 1), { totalDebt: 5, ev: 10, evSales: 1, evEbitda: null });
  assert.equal(t.reasons.ev, undefined);
});

test('Negativer Nenner: nur der Grund, keine Ersatzzahl; Schaetzung mit Hinweis (Owner 05.12.2026)', () => {
  const stock = { asOf: '2026-12-04', fundamentals: { valuation: { available: true, pe: { value: null }, peReason: 'SOURCE_MISSING' }, latest: { ttm: { net_income: { v: -1 } } } } };
  const snap = C.snapshot(stock, { totalDebt: null, pe: null, evEbitda: null, nv: ['pe', null, 'LOSS', 'evEbitda', null, 'EST_NO_DEBT+NEG_EBITDA', 'cashConversion', null, 'LOSS', 'ev', 9e9, 'EST_NO_DEBT'] });
  const pe = C.current(null, C.BY_ID.pe, { snap });
  assert.equal(pe.v, null);
  assert.equal(C.reason(pe.reason), 'Verlust in den letzten 12 Monaten');
  const eve = C.current(null, C.BY_ID.ev_ebitda, { snap });
  assert.equal(eve.v, null);
  assert.equal(C.reason(eve.reason), 'geschätzt, keine Schulden gemeldet; EBITDA negativ');
  assert.equal(snap.neg.cashConversion, undefined, 'nur Bewertungen der Seite');
  const ev = C.current(null, C.BY_ID.enterprise_value, { snap });
  assert.equal(ev.v, 9e9);
  assert.equal(ev.estimated, true);
  assert.equal(ev.note, 'geschätzt, keine Schulden gemeldet');
  assert.equal(C.reason(null), 'nicht in den SEC-Meldungen');
});

test('Zurueckgehaltene Marge und Schaetzung: Wert mit Grund oder nur der Grund', () => {
  const snap = C.snapshot({ fundamentals: {} }, { nv: ['opMargin', 0.40851, 'EST_EBIT_FROM_PRETAX', 'netMargin', null, 'OUT_OF_BAND', 'debtToEquity', null, 'NO_DEBT_REPORTED'] });
  const book = { base: {}, calendar: {}, years: [], quarters: [] };
  const om = C.current(book, C.BY_ID.operating_margin, { snap });
  assert.equal(om.v, 0.40851);
  assert.equal(om.estimated, true);
  assert.equal(om.note, 'geschätzt: Vorsteuerergebnis + Zinsen');
  const nm = C.current(book, C.BY_ID.net_margin, { snap });
  assert.equal(nm.v, null);
  assert.equal(C.reason(nm.reason), 'Extremwert');
  assert.equal(C.reason(C.current(book, C.BY_ID.debt_to_equity, { snap }).reason), 'keine Schulden gemeldet');
});
test('Dividendenrendite zurückgehalten ist nicht „keine Dividende“ (QA 25.12.2026)', () => {
  const grund = (dividendenRenditeStatus) => C.snapshot({ geschaeftszahlen: { dividendenRendite: null, dividendenRenditeStatus } }, null).reasons.dividendYield;
  assert.equal(grund('IMPLAUSIBLE_YIELD'), 'IMPLAUSIBLE_YIELD');
  assert.equal(grund('SOURCE_MISSING'), 'NO_DIVIDEND');
  assert.match(C.reason('IMPLAUSIBLE_YIELD'), /über 50 %/);
  assert.match(C.reason('EPS_BASIS_UNCLEAR'), /nicht plausibel/);
});
