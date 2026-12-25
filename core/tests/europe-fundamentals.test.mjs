// Europa-Geschäftszahlen in Euro (core/europe-fundamentals.js): Vertrag für Fundamental, Screener und Reports.
//   EF-1  Euro-Berichter: Projektion unverändert, Bewertung wie die Projektion (KGV, Dividendenrendite)
//   EF-2  Fremdwährung: Beträge mit dem Kurs umgerechnet, Originalwert bleibt (reported), Einheiten in EUR
//   EF-3  Ohne Wechselkurs: kein Wert und Grund FX_UNAVAILABLE statt einer Zahl in falscher Währung
//   EF-4  Formeln: KGV = Kurs / EPS (nur bei Gewinn), Dividendenrendite = |gezahlte Dividende| / (Kurs × Aktien)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const EF = createRequire(import.meta.url)(join(root, 'core/europe-fundamentals.js'));
const proj = (id) => JSON.parse(readFileSync(join(root, 'core/tests/fixtures/europe-fundamentals', id + '.json'), 'utf8')); // Fixture, siehe README
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), a + ' ≈ ' + b);

test('EF-1 · Euro-Berichter: unverändert, Bewertung wie die Projektion', () => {
  const p = proj('ref_SAP_DE_XETR');
  const e = EF.toEur(p, EF.converter(null));
  assert.equal(e.reportingCurrency, 'EUR');
  assert.equal(e.converted, false);
  assert.equal(e.projection, p, 'keine Kopie, keine Änderung');
  const price = p.fundamentals.valuation.marketCap.value / p.fundamentals.valuation.marketCap.shares;
  const v = EF.valuation(p, e.projection, { price, date: '2026-06-15' }); // vor Ablauf der Dividendensaison (EF-5)
  near(v.pe, p.geschaeftszahlen.kgv, 5e-3);
  near(v.dividendYield, p.geschaeftszahlen.dividendenRendite, 5e-3);
  near(v.marketCap, p.fundamentals.valuation.marketCap.value, 1e-9);
});

test('EF-2 · Fremdwährung: umgerechnet, Original bleibt, Einheiten in EUR', () => {
  const p = JSON.parse(JSON.stringify(proj('ref_SAP_DE_XETR')));
  p.fetch = { ...(p.fetch || {}), currency: 'USD' };
  const f = p.fundamentals;
  f.units = Object.fromEntries(Object.entries(f.units || {}).map(([k, u]) => [k, String(u).replace(/^EUR/, 'USD')]));
  const rate = 0.5, conv = (v, c) => (c === 'EUR' ? v : c === 'USD' ? v * rate : null);
  const e = EF.toEur(p, conv);
  assert.equal(e.converted, true);
  assert.equal(e.reportingCurrency, 'USD');
  const a = e.projection.fundamentals.latest.annual.revenue, o = f.latest.annual.revenue;
  near(a.v, o.v * rate);
  assert.deepEqual(a.reported, { v: o.v, currency: 'USD' });
  assert.ok(Object.values(e.projection.fundamentals.units).every((u) => !/^USD/.test(u)), 'Einheiten in EUR');
  assert.match(e.projection.fundamentals.fxNote, /USD in Euro umgerechnet/);
  assert.equal(f.latest.annual.revenue.v, o.v, 'Original unverändert');
});

test('EF-3 · Ohne Wechselkurs: Lücke mit Grund statt falscher Zahl', () => {
  const p = JSON.parse(JSON.stringify(proj('ref_SAP_DE_XETR')));
  p.fetch = { ...(p.fetch || {}), currency: 'GEL' };
  p.fundamentals.units = Object.fromEntries(Object.entries(p.fundamentals.units || {}).map(([k, u]) => [k, String(u).replace(/^EUR/, 'GEL')]));
  const e = EF.toEur(p, EF.converter(null));
  assert.equal(e.projection.fundamentals.latest.annual.revenue.v, null);
  assert.ok(e.missing > 0);
  const v = EF.valuation(p, e.projection, { price: 100, date: '2026-12-18' });
  assert.equal(v.pe, null);
  assert.equal(v.reasons.pe, 'FX_UNAVAILABLE');
  assert.equal(v.reasons.dividendYield, 'FX_UNAVAILABLE');
});

test('EF-4 · Formeln: KGV nur bei Gewinn, Dividendenrendite aus gezahlter Dividende', () => {
  const p = JSON.parse(JSON.stringify(proj('ref_ALV_DE_XETR')));
  const f = p.fundamentals, price = 400;
  const v = EF.valuation(p, p, { price, date: '2026-12-18' });
  const eps = (f.latest.ttm.eps_diluted || f.latest.annual.eps_diluted).v;
  near(v.pe, price / eps);
  const sh = (f.latest.annual.shares_outstanding || f.latest.annual.diluted_weighted_average_shares).v;
  near(v.dividendYield === null ? v.dividendYieldStale : v.dividendYield, Math.abs((f.latest.ttm.dividends_paid || f.latest.annual.dividends_paid).v) / (price * sh));
  for (const k of ['ttm', 'annual']) if (f.latest[k].eps_diluted) f.latest[k].eps_diluted.v = -1;
  const loss = EF.valuation(p, p, { price, date: '2026-12-18' });
  assert.equal(loss.pe, null);
  assert.equal(loss.reasons.pe, 'LOSS');
  assert.equal(EF.valuation(p, p, null).reason, 'NO_PRICE');
});

test('EF-5 · Dividendenrendite: veraltetes Geschäftsjahr zeigt keine Rendite (Regel aus unternehmen.js), zwölf Monate gehen vor', () => {
  const p = JSON.parse(JSON.stringify(proj('ref_ALV_DE_XETR'))), f = p.fundamentals;
  delete f.latest.ttm.dividends_paid;
  const end = f.latest.annual.dividends_paid.end, tag = (n) => new Date(Date.parse(end) + n * 864e5).toISOString().slice(0, 10);
  const frisch = EF.valuation(p, p, { price: 400, date: tag(170) });
  assert.ok(frisch.dividendYield > 0);
  assert.equal(frisch.dividendPeriod.art, 'GJ');
  const alt = EF.valuation(p, p, { price: 400, date: tag(200) });
  assert.equal(alt.dividendYield, null);
  assert.equal(alt.reasons.dividendYield, 'DIVIDEND_PERIOD_STALE');
  near(alt.dividendYieldStale, frisch.dividendYield);
  f.latest.ttm.dividends_paid = { v: f.latest.annual.dividends_paid.v / 2, end: tag(180) };
  const ttm = EF.valuation(p, p, { price: 400, date: tag(200) });
  near(ttm.dividendYield, frisch.dividendYield / 2);
  assert.equal(ttm.dividendPeriod.art, 'TTM');
});
