// Screener-Spalten aus dem Fundamental-Katalog (07.12.2026): derselbe Wert wie auf der Fundamental-Seite,
// leer nur mit Grund. Synthetische Buecher, ohne Live-Daten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CATALOG_COLUMNS, catalogColumns, COLUMNS, FORMULAS } from '../../products/screener/producer/build-universe.mjs';
const require = createRequire(import.meta.url);
const C = require('../../fundamental/engine/catalog.js');
const Fields = require('../engine/fields.js');

function synthBook(sic4, rows) {
  const units = {}, annual = {};
  for (const [m, vals] of Object.entries(rows)) {
    units[m] = m.includes('shares') ? 'shares' : 'USD';
    annual[m] = Object.entries(vals).map(([fy, v]) => [Number(fy), fy + '-12-31', v, 0, 0]);
  }
  return C.fromHistory({ schema: 'vu-fundamental-history-1.0.0', cik: '0000000001', asOf: '2026-12-01', sic4, units, annual, filings: [['0000000001-26-000001', '2026-02-01']] }, null);
}
const ROWS = { revenue: { 2024: 1000, 2025: 1200 }, operating_income: { 2024: 150, 2025: 200 }, interest_expense: { 2024: 20, 2025: 25 },
  current_assets: { 2024: 600, 2025: 700 }, current_liabilities: { 2024: 400, 2025: 400 }, total_assets: { 2024: 2000, 2025: 2100 },
  dividends_paid: { 2024: 40, 2025: 45 }, diluted_weighted_average_shares: { 2024: 100, 2025: 100 } };

test('jede Katalogspalte ist Artefaktspalte, hat Formel, Feld und Katalogkennzahl', () => {
  for (const [col, id] of Object.entries(CATALOG_COLUMNS)) {
    assert.ok(C.BY_ID[id], id);
    assert.ok(COLUMNS.includes(col), col);
    assert.ok(FORMULAS[col], col);
    const f = Fields.FIELDS.find((x) => x.col === col);
    assert.ok(f && f.available !== false, col + ' ohne freigeschaltetes Feld');
  }
});

test('Werte sind die der Fundamental-Seite (catalog.current)', () => {
  const b = synthBook('3571', ROWS), r = catalogColumns(b);
  assert.equal(r.values.curRatio, 700 / 400);
  assert.equal(r.values.intCov, 200 / 25);
  for (const [col, id] of Object.entries(CATALOG_COLUMNS)) assert.equal(r.values[col], C.current(b, C.BY_ID[id]).v ?? null, col);
});

test('leer nur mit Grund: Bank FIN_NA, fehlende Eingangswerte NOT_REPORTED, ohne Buch NO_SEC_DATA', () => {
  const why = (r) => { const o = {}; for (let i = 0; i < r.reasons.length; i += 3) o[r.reasons[i]] = r.reasons[i + 2]; return o; };
  const ind = catalogColumns(synthBook('3571', ROWS));
  for (const [col, v] of Object.entries(ind.values)) if (v === null) assert.equal(why(ind)[col], 'NOT_REPORTED', col);
  assert.equal(why(ind).pioF, 'NOT_REPORTED', 'Piotroski ohne alle Eingangswerte');
  const bank = why(catalogColumns(synthBook('6021', ROWS)));
  for (const col of ['curRatio', 'intCov', 'altZ', 'pioF', 'payout']) assert.equal(bank[col], 'FIN_NA', col);
  const none = catalogColumns(null);
  assert.deepEqual(Object.values(none.values), Object.keys(CATALOG_COLUMNS).map(() => null));
  assert.deepEqual(Object.values(why(none)), Object.keys(CATALOG_COLUMNS).map(() => 'NO_SEC_DATA'));
});
