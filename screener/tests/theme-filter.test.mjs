// Themenfilter (Owner 06.12.2026): dieselbe Zugehörigkeit wie Discover, Kern (th) und Kern plus erweiterter Kreis (thx).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { COLUMNS } from '../../products/screener/producer/build-universe.mjs';
const require = createRequire(import.meta.url);
const Fields = require('../engine/fields.js');
const Query = require('../engine/query.js');
const Engine = require('../engine/engine.js');

function fixture() {
  const rows = [
    { s: 'AAA', n: 'Alpha', th: ['ki'], thx: ['ki', 'robotik'] },
    { s: 'BBB', n: 'Beta', th: null, thx: ['ki'] },
    { s: 'CCC', n: 'Gamma', th: ['robotik'], thx: ['robotik'] },
    { s: 'DDD', n: 'Delta', th: null, thx: null }
  ];
  const cols = {};
  for (const c of COLUMNS) cols[c] = rows.map((r) => (c in r ? r[c] : c === 'co' ? 'US' : null));
  return Engine.createDataset({ schema: 'vu-screener-universe-1.0.0', cols, dict: { themes: { ki: 'Künstliche Intelligenz', robotik: 'Robotik & Automation' } } });
}
const run = (ds, field, value) => Engine.evaluate(ds, Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters: [{ field, op: 'in', value }] }] })).indices.map((i) => ds.symbol(i)).sort();

test('Themenfilter: Kern und erweiterter Kreis sind zwei Kriterien über Listen-Spalten', () => {
  assert.ok(COLUMNS.includes('th') && COLUMNS.includes('thx'));
  for (const id of ['theme', 'themeWide']) { const f = Fields.field(id); assert.ok(f && f.kind === 'enum' && f.multi && f.available, id); }
  const ds = fixture();
  assert.deepEqual(run(ds, 'theme', ['ki']), ['AAA']);
  assert.deepEqual(run(ds, 'themeWide', ['ki']), ['AAA', 'BBB']);
  assert.deepEqual(run(ds, 'theme', ['ki', 'robotik']), ['AAA', 'CCC']);
  assert.equal(Fields.enumLabel('theme', 'ki', { themes: { ki: 'Künstliche Intelligenz' } }), 'Künstliche Intelligenz');
  const fromLink = Query.fromParams('f=' + encodeURIComponent('themeWide:in:ki'));
  assert.deepEqual(Query.filters(fromLink).map((f) => [f.field, f.value]), [['themeWide', ['ki']]], 'Link „Alle im Screener“ aus der Discover-Themenseite');
});

test('Gebautes Universum trägt die Themen aus Discover', { skip: !existsSync(new URL('../data/universe-US_REAL.json', import.meta.url)) }, () => {
  const u = JSON.parse(readFileSync(new URL('../data/universe-US_REAL.json', import.meta.url), 'utf8'));
  assert.equal(u.dict.themes.ki.length > 0, true);
  const kern = u.cols.th.filter((x) => x && x.includes('ki')).length, weit = u.cols.thx.filter((x) => x && x.includes('ki')).length;
  assert.ok(kern > 0 && weit > kern, 'KI: Kern ' + kern + ', mit erweitertem Kreis ' + weit);
  u.cols.th.forEach((x, k) => { if (x) for (const id of x) assert.ok(u.cols.thx[k].includes(id), u.cols.s[k]); });
});
