/* screener/europe-query.js: Suche über europäische Aktien für die KI auf den Zeilen des Screeners Europa
   (universe-EUROPE.json). Feste Zeilen, kein Netz, nichts wird geschrieben. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const EQ = require('../europe-query.js');
const Cal = require('../../core/europe-exchange-calendar.js');

const z = (name, extra) => ({ securityId: 'ref_' + name, name, ticker: name + '.DE', country: 'DE', mic: 'XETR', currency: 'EUR', asOf: '2026-12-18', indexes: ['DAX'],
  href: '/discover/#/s/EUROPE/ref_' + name, price: 100, r1m: 1, r3m: 2, r6m: 3, r1y: 10, fromHigh52w: -5, vsSma50: 1, ...extra });
const rows = [
  z('A', { r1m: 7.7 }), z('B', { r1m: -3 }), z('C', { r1m: null }), z('D', { r1m: 4, indexes: ['MDAX'] }),
  z('E', { r1m: 9, country: 'FR', mic: 'XPAR', indexes: ['CAC 40'] }), z('F', { r1m: 12, asOf: '2026-11-20' }),
];
const NOW = Date.parse('2026-12-20T12:00:00Z');

test('Abbildung der US-Felder auf die Europa-Spalten (Verhältnis -> Prozentpunkte), Index und Land, Unbekanntes wird benannt', () => {
  const q = EQ.validate({ filters: [{ field: 'index', op: 'in', values: ['dax', 'Euro Stoxx 50', 'S&P'] }, { field: 'perf1y', op: 'gt', value: 0.05 },
    { field: 'peTtm', op: 'lt', value: 20 }, { field: 'country', op: 'in', values: ['de'] }, { field: 'distance52wHigh', op: 'between', value: -0.1, value2: 0 }],
    sort: { field: 'perf1m', dir: 'desc' }, limit: 500 });
  assert.deepEqual(q.indexes, ['DAX', 'EURO STOXX 50']);
  assert.deepEqual(q.countries, ['DE']);
  assert.deepEqual(q.filters.map((f) => [f.col, f.op, f.value, f.value2]), [['r1y', 'gt', 5, undefined], ['fromHigh52w', 'between', -10, 0]]);
  assert.deepEqual(q.dropped, ['peTtm']);
  assert.equal(q.limit, 100);
  assert.deepEqual(q.sort, { field: 'perf1m', col: 'r1m', dir: 'desc' });
  assert.deepEqual(EQ.validate({ sort: { field: 'marketCap', dir: 'desc' } }).dropped, ['sort:marketCap'], 'keine Börsenwerte für Europa: benannt, nicht umgebogen');
});

test('„Welche DAX-Aktien liefen zuletzt am besten“: DAX-Werte nach 1 Monat, leere Werte zuletzt, veraltete Schlüsse wie im Screener Europa ausgeblendet', () => {
  const q = EQ.validate({ filters: [{ field: 'index', op: 'in', values: ['DAX'] }], sort: { field: 'perf1m', dir: 'desc' }, limit: 10 });
  const r = EQ.run(rows, q, { calendar: Cal, now: NOW });
  assert.equal(r.stale, 1, 'F: letzter Schluss mehr als drei Börsentage alt (screener/europa/europa.js MAX_LAG)');
  assert.equal(r.universe, 5);
  assert.deepEqual(r.rows.map((x) => x.name), ['A', 'B', 'C']);
  const ohneKalender = EQ.run(rows, q, { now: NOW });
  assert.equal(ohneKalender.rows[0].name, 'F', 'ohne Kalender keine Ausblendung');
  assert.deepEqual(EQ.run(rows, EQ.validate({ filters: [{ field: 'country', op: 'in', values: ['FR'] }] }), { calendar: Cal, now: NOW }).rows.map((x) => x.name), ['E']);
  assert.deepEqual(EQ.run(rows, EQ.validate({ filters: [{ field: 'perf1m', op: 'gt', value: 0 }], sort: { field: 'perf1m', dir: 'asc' } }), { calendar: Cal, now: NOW }).rows.map((x) => x.name), ['D', 'A', 'E']);
});

test('Regel-Chips und Werte auf Deutsch', () => {
  const q = EQ.validate({ filters: [{ field: 'index', op: 'in', values: ['DAX'] }, { field: 'perf1m', op: 'gt', value: 0.05 }, { field: 'price', op: 'lt', value: 50 }], sort: { field: 'perf1y', dir: 'asc' } });
  assert.deepEqual(EQ.rules(q).map((x) => x.text), ['Index: DAX', '1 Monat über +5 %', 'Kurs unter 50,00 €', 'Sortiert nach 1 Jahr, aufsteigend']);
  assert.equal(EQ.value('r1m', 7.73), '+7,7 %');
  assert.equal(EQ.value('r1m', -0.26), '−0,3 %');
  assert.equal(EQ.value('price', 187.2), '187,20 €');
  assert.equal(EQ.value('r1y', null), '–');
});
