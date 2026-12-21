import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Query = require('../engine/query.js');
const Engine = require('../engine/engine.js');
const Adapters = require('../engine/adapters.js');

/* Europa im Haupt-Screener (Owner 20.12.2026): Zeilen aus universe-EUROPE.json haengen sich an das US-Universum an,
   Kurse in Euro, Link und Merken ueber die securityId; US-Zeilen bleiben unveraendert. */
const US_COLS = ['s', 'n', 'ex', 'co', 'cls', 'sec', 'ipo', 'idx', 'price', 'chg1d', 'perf1m', 'perf1y', 'dist52wH', 'distSma50', 'revenue'];
function us() {
  const rows = [{ s: 'NVDA', n: 'NVIDIA Corp', ex: 'NASDAQ', co: 'US', cls: 'EQUITY_COMMON', price: 180.5, chg1d: 0.012, revenue: 1e11 }];
  const cols = {};
  for (const c of US_COLS) cols[c] = rows.map((r) => (c in r ? r[c] : null));
  return { schema: 'vu-screener-universe-1.0.0', asOf: '2026-12-18', cols };
}
const EU = {
  schema: 'vu-screener-europe-1', asOf: '2026-12-18', currency: { display: 'EUR' },
  rows: [
    { securityId: 'ref_SAP_DE_XETR', instrumentId: 'vu_c19e9fc706e870', ticker: 'SAP.DE', name: 'SAP SE', mic: 'XETR', exchange: 'Xetra', exchangeCountry: 'DE', indexes: ['DAX'], price: 187.2, currency: 'EUR', r1d: 2.1, r1m: -3.5, r1y: -10, fromHigh52w: -25.4, vsSma50: 1.2 },
    { securityId: 'ref_NESN_SW_XSWX', instrumentId: 'vu_028651638c7c5c', ticker: 'NESN.SW', name: 'Nestlé S.A.', mic: 'XSWX', exchange: 'SIX Swiss Exchange', exchangeCountry: 'CH', price: 91.56, currency: 'EUR', originalCurrency: 'CHF', r1d: 0.8 },
    { securityId: 'kaputt', ticker: 'BAD.DE', price: 1 },
    { securityId: 'ref_NVDA_DE_XETR', ticker: 'NVDA', price: 150 }
  ]
};

test('mergeEurope: gültige Europa-Zeilen angehängt, Prozent als Verhältnis, US-Zeilen unverändert', () => {
  const a = us(), before = JSON.stringify(a.cols.s.map((_, i) => US_COLS.map((c) => a.cols[c][i])));
  assert.equal(Adapters.mergeEurope(a, EU), 2, 'ungültige securityId und schon belegtes Kürzel fallen weg');
  assert.equal(JSON.stringify([0].map((i) => US_COLS.map((c) => a.cols[c][i]))), before);
  assert.deepEqual(a.cols.s, ['NVDA', 'SAP.DE', 'NESN.SW']);
  assert.deepEqual(a.cols.rg, [null, 'EUROPE', 'EUROPE']);
  assert.deepEqual(a.cols.eu, [null, 'ref_SAP_DE_XETR', 'ref_NESN_SW_XSWX']);
  assert.equal(a.cols.chg1d[1], 0.021);
  assert.equal(a.cols.dist52wH[1], -0.254);
  assert.equal(a.cols.revenue[1], null, 'keine SEC-Kennzahlen für Europa');
  assert.deepEqual(a.cols.co, ['US', 'DE', 'CH']);
  assert.equal(a.count, 3);
  assert.equal(Adapters.mergeEurope(us(), null), 0);
  assert.equal(Adapters.mergeEurope(us(), { schema: 'falsch', rows: [] }), 0);
});

test('Filter Börsenland Deutschland findet SAP.DE; Kurs in Euro; US-Kurs bleibt in Dollar', () => {
  const a = us(); Adapters.mergeEurope(a, EU);
  const ds = Engine.createDataset(a);
  const r = Engine.evaluate(ds, Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters: [{ field: 'country', op: 'in', value: ['DE'] }] }] }));
  assert.deepEqual(r.indices.map((i) => ds.symbol(i)), ['SAP.DE']);
  const eu = Engine.evaluate(ds, Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters: [{ field: 'region', op: 'in', value: ['EU'] }] }] }));
  assert.deepEqual(eu.indices.map((i) => ds.symbol(i)).sort(), ['NESN.SW', 'SAP.DE']);
  assert.match(ds.text('price', 1), /€$/);
  assert.match(ds.text('price', 0), /\$$/);
  assert.doesNotMatch(ds.text('revenue', 1), /SEC/, 'Europa: kein SEC-Hinweis');
});

test('Static-Adapter lädt Europa mit, Kursreihe aus Discover Europa; fehlt die Datei, bleibt es beim US-Universum', async () => {
  const urls = [];
  const a = Adapters.StaticUniverseAdapter({ fetchJson: async (u) => { urls.push(u); if (u.endsWith('universe-US_REAL.json')) return us(); if (u.endsWith('universe-EUROPE.json')) return EU; if (u.includes('/europe/series/')) return { points: [['2026-12-18', 187.2]] }; throw Error('404'); } });
  await a.load();
  assert.equal(a.dataset().size, 3);
  assert.equal(a.info().count, 1, 'Zahl der US-Aktien bleibt die der Kopfdatei');
  assert.equal(a.info().europe.count, 2);
  assert.equal(a.europeId('SAP.DE'), 'ref_SAP_DE_XETR');
  assert.equal(a.europeId('NVDA'), null);
  assert.deepEqual(await a.sparkSeries('SAP.DE'), [['2026-12-18', 187.2]]);
  assert.ok(urls.includes('/discover/data/europe/series/ref_SAP_DE_XETR.json'));
  const b = Adapters.StaticUniverseAdapter({ fetchJson: async (u) => { if (u.endsWith('universe-US_REAL.json')) return us(); throw Error('404'); } });
  await b.load();
  assert.equal(b.dataset().size, 1);
  const c = Adapters.StaticUniverseAdapter({ europeUrl: null, fetchJson: async (u) => { assert.ok(!u.includes('EUROPE')); return us(); } });
  await c.load();
  assert.equal(c.dataset().size, 1);
});

/* Kursfilter mit Europa (Folgearbeit 21.12.2026): „Kurs > X $“ verglich US-Dollar mit Euro. Geldspalten vergleichen jetzt in
   US-Dollar, Europa-Beträge mit dem einen EZB-Kurs des Europa-Universums (currency.compare, build-europe.mjs, zentraler FX-Layer);
   angezeigt bleibt Euro. US-Ergebnisse bleiben byte-gleich. */
test('Geldfilter mit Europa: Vergleich in US-Dollar über currency.compare, Anzeige in Euro, US unverändert', () => {
  const EUc = { ...EU, currency: { display: 'EUR', compare: { currency: 'USD', perUnit: { EUR: 1.1 }, asOf: '2026-12-18', source: 'ecb' } } };
  const q = (filters, sort) => Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters }], ...(sort ? { sort } : {}) });
  /* SAP 187,20 € = 205,92 $; NVDA 180,50 $; Nestlé 91,56 € = 100,72 $. */
  const a = us(); Adapters.mergeEurope(a, EUc);
  const ds = Engine.createDataset(a);
  const over200 = Engine.evaluate(ds, q([{ field: 'price', op: 'gt', value: 200 }]));
  assert.deepEqual(over200.indices.map((i) => ds.symbol(i)), ['SAP.DE'], '187,20 € liegen über 200 $');
  const under185 = Engine.evaluate(ds, q([{ field: 'price', op: 'lt', value: 185 }]));
  assert.deepEqual(under185.indices.map((i) => ds.symbol(i)).sort(), ['NESN.SW', 'NVDA'], 'ohne Umrechnung wäre SAP (187,20) nicht unter 185 – richtig; NVDA 180,50 $ ja');
  assert.match(ds.text('price', 1), /^187,20\s€$/, 'Anzeige weiter in Euro');
  assert.equal(ds.value('price', 1), 187.2, 'ds.value bleibt der Euro-Betrag');
  const why = Engine.why(ds, q([{ field: 'price', op: 'gt', value: 200 }]), 1)[0].items[0];
  assert.equal(why.pass, true); assert.match(why.shown, /€$/);
  const sorted = Engine.sortIndices(ds, q([], { field: 'price', dir: 'desc' }), [0, 1, 2]).map((i) => ds.symbol(i));
  assert.deepEqual(sorted, ['SAP.DE', 'NVDA', 'NESN.SW'], 'Sortierung in US-Dollar');
  /* Ohne Kurs: Europa nimmt am Geldfilter nicht teil (nie Euro als Dollar). */
  const b = us(); Adapters.mergeEurope(b, EU);
  const dsb = Engine.createDataset(b);
  assert.deepEqual(Engine.evaluate(dsb, q([{ field: 'price', op: 'gt', value: 1 }])).indices.map((i) => dsb.symbol(i)), ['NVDA']);
  /* Nur US: dieselbe Spalte, dieselben Treffer, dieselbe Reihenfolge wie ohne Europa. */
  const onlyUs = us(), dsu = Engine.createDataset(onlyUs);
  assert.equal(dsu.compareColumn('price'), dsu.column('price'));
  const usFilter = [{ field: 'country', op: 'in', value: ['US'] }, { field: 'price', op: 'gt', value: 100 }];
  assert.deepEqual(Engine.evaluate(ds, q(usFilter)).indices.map((i) => ds.symbol(i)), Engine.evaluate(dsu, q(usFilter)).indices.map((i) => dsu.symbol(i)));
  assert.deepEqual(Engine.histogram(dsu, 'price'), Engine.histogram(Engine.createDataset(us()), 'price'));
});

/* Owner 21.12.2026: Quant-, Technik- und Chartbild-Filter gelten auch für Europa (build-europe.mjs, Spaltennamen wie US). */
test('mergeEurope: Quant-Faktoren, Technik, Chartbild und relative Stärke einer Europa-Zeile; Filter greifen; US unverändert', () => {
  const cols = ['fQuality', 'fMomentum', 'fRisk', 'fAvail', 'rsi14', 'distSma200', 'tiOut', 'tiStr', 'tiEw', 'rsPct'];
  const a = us(); cols.forEach((c) => { a.cols[c] = [null]; });
  const before = JSON.stringify(cols.map((c) => a.cols[c][0]));
  const eu = { ...EU, rows: [{ ...EU.rows[0], quant: { fQuality: 54.29, fMomentum: 59.24, fRisk: 21.91, fAvail: 6, fBogus: 1 }, tech: { rsi14: 45.78, distSma200: 0.1076 },
    tiOut: 'BULLISH', tiStr: 'CORRECTION_IN_UPTREND', tiEw: 'LOW', rsPct: 60.65 }] };
  assert.equal(Adapters.mergeEurope(a, eu), 1);
  assert.deepEqual(cols.map((c) => a.cols[c][1]), [54.29, 59.24, 21.91, 6, 45.78, 0.1076, 'BULLISH', 'CORRECTION_IN_UPTREND', 'LOW', 60.65]);
  assert.equal(a.cols.fBogus, undefined, 'nur bekannte Spalten');
  assert.equal(JSON.stringify(cols.map((c) => a.cols[c][0])), before, 'US-Zeile unverändert');
});
