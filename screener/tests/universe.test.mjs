import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { indicators, COLUMNS, technicalIntelligenceColumns, TI_MAX_AGE_DAYS, technicalWorldColumns, TW_MAX_AGE_DAYS } from '../../products/screener/producer/build-universe.mjs';
import { sectorFromSic, sectorForIssuer } from '../../products/screener/producer/sic.mjs';
const require = createRequire(import.meta.url);
const Fields = require('../engine/fields.js');
const Query = require('../engine/query.js');
const Engine = require('../engine/engine.js');

test('Indikatoren aus der Tagesreihe: RSI, SMA-Kreuz, 1W, YTD', () => {
  const pts = [];
  const start = Date.UTC(2025, 8, 1);
  for (let i = 0; i < 260; i++) pts.push([new Date(start + i * 864e5).toISOString().slice(0, 10), 100 + i]);
  const x = indicators(pts);
  assert.equal(Math.round(x.rsi14), 100); // nur Anstiege
  assert.ok(x.sma50vs200 > 0);
  assert.ok(Math.abs(x.perf1w - (359 / 354 - 1)) < 1e-9);
  assert.ok(x.perfYtd > 0);
  assert.ok(x.bollB > 0.5);
  const flat = indicators(pts.map(([d]) => [d, 50]));
  assert.equal(flat.rsi14, 50); assert.equal(flat.bollB, null);
  assert.deepEqual(Object.values(indicators(null)).filter((v) => v !== null), []);
});

test('SIC-Sektorzuordnung ist deterministisch und offengelegt', () => {
  assert.equal(sectorFromSic('3674'), 'tech');
  assert.equal(sectorFromSic('7372'), 'tech');
  assert.equal(sectorFromSic('2834'), 'health');
  assert.equal(sectorFromSic('6798'), 'estate');
  assert.equal(sectorFromSic('6022'), 'fin');
  assert.equal(sectorFromSic('1311'), 'energy');
  assert.equal(sectorFromSic('4911'), 'util');
  assert.equal(sectorFromSic('3711'), 'discretionary');
  assert.equal(sectorFromSic(null), null);
});

test('Chartbild-Spalten: nur bekannte Zustaende, veraltete Titel bleiben leer', () => {
  const { byTicker, meta } = technicalIntelligenceColumns({ schemaVersion: 'vu-ti-api-3.0.0', generatedAt: '2026-10-03T00:00:00Z', rows: [
    { t: 'AAA', asOf: '2026-10-01', outlook: 'BULLISH', structure: 'CORRECTION_IN_UPTREND', elliottApplicable: 'LOW' },
    { t: 'BBB', asOf: '2026-09-10', outlook: 'BEARISH', structure: 'RALLY_IN_DOWNTREND', elliottApplicable: null },
    { t: 'CCC', asOf: '2024-10-11', outlook: 'BULLISH', structure: 'UPTREND_ADVANCING', elliottApplicable: 'HIGH' },
    { t: 'DDD', asOf: '2026-10-01', outlook: 'KAUFEN', structure: 'X', elliottApplicable: 'SURE' }] });
  assert.deepEqual(byTicker.get('AAA'), { tiOut: 'BULLISH', tiStr: 'CORRECTION_IN_UPTREND', tiEw: 'LOW' });
  assert.deepEqual(byTicker.get('BBB'), { tiOut: 'BEARISH', tiStr: 'RALLY_IN_DOWNTREND', tiEw: null });
  assert.equal(byTicker.has('CCC'), false, 'aelter als ' + TI_MAX_AGE_DAYS + ' Tage');
  assert.deepEqual(byTicker.get('DDD'), { tiOut: null, tiStr: null, tiEw: null });
  assert.equal(meta.asOf, '2026-10-01'); assert.equal(meta.stale, 1);
  assert.equal(technicalIntelligenceColumns(null).meta, null);
  /* Bezug Baudatum: ein insgesamt veralteter Index liefert keine Zustaende (Code-Review M3) */
  const old = technicalIntelligenceColumns({ rows: [{ t: 'AAA', asOf: '2026-10-01', outlook: 'BULLISH', structure: 'UPTREND_ADVANCING', elliottApplicable: 'LOW' }] }, { now: '2027-01-15' });
  assert.equal(old.byTicker.size, 0); assert.equal(old.meta.stale, 1);
});

test('Technical-Spalten: Abbildung, Wahrheitswerte als 1/0, veraltete Titel bleiben leer', () => {
  const art = { schemaVersion: 'vu-technical-screener-1.0.0', asOf: '2026-10-23', cols: {
    s: ['AAA', 'BBB', 'CCC'], asOf: ['2026-10-23', '2026-10-01', '2026-10-22'],
    atrPct: [0.031, 0.02, NaN], adx: [28.5, 10, null], supertrendUp: [true, false, false], aboveCloud: [false, true, null],
    formationActive: [['BULL_FLAG', 'GAP_UP'], [], []], formationConfirmed: [['GAP_UP'], [], []] } };
  const { byTicker, meta } = technicalWorldColumns(art, { now: '2026-10-25' });
  const a = byTicker.get('AAA');
  assert.equal(a.twAtr, 0.031); assert.equal(a.twAdx, 28.5); assert.equal(a.twSt, 1); assert.equal(a.twCloud, 0);
  assert.deepEqual(a.twForm, ['BULL_FLAG', 'GAP_UP']); assert.deepEqual(a.twFormC, ['GAP_UP']);
  assert.equal(a.twMfi, null, 'fehlende Quellspalte ergibt leer');
  assert.equal(byTicker.has('BBB'), false, 'aelter als ' + TW_MAX_AGE_DAYS + ' Tage');
  assert.equal(byTicker.get('CCC').twAtr, null, 'NaN wird leer'); assert.equal(byTicker.get('CCC').twCloud, null);
  assert.equal(meta.stale, 1); assert.equal(meta.asOf, '2026-10-23');
  assert.equal(technicalWorldColumns(null).meta, null);
  assert.equal(technicalWorldColumns(art, { now: '2027-01-15' }).byTicker.size, 0, 'insgesamt veraltet');
  for (const t of ['BULL_FLAG', 'GAP_UP']) assert.notEqual(Fields.enumLabel('chartPattern', t, { formations: { BULL_FLAG: 'Bullenflagge', GAP_UP: 'Kurslücke aufwärts' } }), t);
});

const tiIndex = new URL('./fixtures/universe/index.json.gz', import.meta.url);
test('Chartbild-Index im Repo deckt die Registry-Zustaende ab', { skip: !existsSync(tiIndex) && 'Index fehlt' }, () => {
  const { byTicker } = technicalIntelligenceColumns(JSON.parse(gunzipSync(readFileSync(tiIndex)).toString('utf8')));
  assert.ok(byTicker.size > 1000, 'zu wenige Chartbild-Titel: ' + byTicker.size);
  for (const v of byTicker.values()) {
    if (v.tiOut) assert.notEqual(Fields.enumLabel('tiOutlook', v.tiOut), v.tiOut, v.tiOut);
    if (v.tiStr) assert.notEqual(Fields.enumLabel('tiStructure', v.tiStr), v.tiStr, v.tiStr);
    if (v.tiEw) assert.notEqual(Fields.enumLabel('tiElliottApplicable', v.tiEw), v.tiEw, v.tiEw);
  }
});

test('Jede verfuegbare Registry-Spalte existiert im Artefakt', async () => {
  /* Spalten nur der Europa-Zeilen (europeOnly, z. B. Dividendenrendite) stehen im Europa-Artefakt (europe-fundamentals.mjs). */
  const { FUND_COLUMNS } = await import('../../products/screener/producer/europe-fundamentals.mjs');
  for (const f of Fields.FIELDS) if (f.available && !f.derive) assert.ok(f.europeOnly ? FUND_COLUMNS.includes(f.col) && !COLUMNS.includes(f.col) : COLUMNS.includes(f.col), f.id + ' -> ' + f.col);
});

// Gegen das echte Artefakt, sofern lokal gebaut (node products/screener/producer/build-universe.mjs).
const path = new URL('../data/universe-US_REAL.json', import.meta.url);
test('Echtes Universum: Umfang, Trichter und Plausibilitaet', { skip: !existsSync(path) && 'Artefakt nicht gebaut' }, () => {
  const art = JSON.parse(readFileSync(path, 'utf8'));
  const ds = Engine.createDataset(art);
  assert.ok(ds.size > 4000, 'Universum zu klein: ' + ds.size);
  for (const c of COLUMNS) assert.equal(art.cols[c].length, ds.size, c);
  const q = Query.validate({ v: 1, groups: [{ id: 'g1', op: 'AND', filters: [
    { field: 'sector', op: 'in', value: ['tech'] },
    { field: 'marketCap', op: 'lt', value: 1e9 },
    { field: 'priceVsSma200', op: 'gt', value: 0 },
    { field: 'distance52wHigh', op: 'gt', value: -0.05 }] }] });
  const r = Engine.evaluate(ds, q);
  const counts = r.funnel.map((s) => s.count);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] <= counts[i - 1]);
  assert.equal(counts.at(-1), r.count);
  for (const i of r.indices) {
    assert.equal(ds.value('sector', i), 'tech');
    assert.ok(ds.value('marketCap', i) < 1e9);
    assert.ok(Engine.why(ds, q, i)[0].items.every((x) => x.pass === true));
  }
  // Werte in plausiblen Bereichen (Einheitenfehler fielen hier auf)
  const range = (id, lo, hi) => { const c = ds.column(id); for (const v of c) if (v !== null) assert.ok(v >= lo && v <= hi, id + '=' + v); };
  range('rsi', 0, 100); range('grossMargin', -50, 1.0001); range('relativeStrengthPct', 0, 100); range('qualityFactor', 0, 100);
  // Aktienbasis: ADRs/Fremdwaehrung ohne Bewertung, US-Emittenten mit Bewertung
  const vq = (sym) => art.cols.vq[ds.indexOf(sym)];
  for (const sym of ['TSM', 'BHP', 'LTM', 'TM']) if (ds.indexOf(sym) >= 0) { assert.notEqual(vq(sym), 'OK', sym); assert.equal(ds.value('marketCap', ds.indexOf(sym)), null, sym); assert.equal(ds.value('pe', ds.indexOf(sym)), null, sym); }
  for (const sym of ['NVDA', 'AAPL', 'ADP', 'JPM']) if (ds.indexOf(sym) >= 0) { assert.equal(vq(sym), 'OK', sym); assert.ok(ds.value('marketCap', ds.indexOf(sym)) > 5e10, sym); }
  for (const m of ds.column('marketCap')) if (m !== null) assert.ok(m > 0 && m < 7e12);
  // Vor dem Discover-Fix zurueckgehalten, danach korrekt berechnet - nie ein Kleinstwert.
  for (const sym of ['HNGE', 'CHWY']) if (ds.indexOf(sym) >= 0) { const m = ds.value('marketCap', ds.indexOf(sym)); assert.ok(m === null || m > 1e9, sym + ' ' + m); }
  if (ds.indexOf('TEM') >= 0) assert.equal(ds.value('marketCap', ds.indexOf('TEM')), null);
  const mc = ds.column('marketCap'), dv = ds.column('dollarVolume');
  for (let i = 0; i < ds.size; i++) if (mc[i] !== null && dv[i] !== null) assert.ok(dv[i] / mc[i] <= 1, ds.symbol(i));
  // Quant-Gesamtscore bleibt gesperrt, solange die Publikation es nicht erlaubt
  assert.equal(art.factorPublication.compositeAllowed, false);
  assert.equal(Fields.field('quantScore').available, false);
});

test("ST-1 · Supertrader-Methoden (Z5): Spalten aus dem veroeffentlichten Kandidatenstand, fail closed", async () => {
  const { supertraderColumns } = await import('../../products/screener/producer/build-universe.mjs');
  const { screenerColumns } = await import('../../scripts/supertrader/source-faithful/product/screener-export.mjs');
  const { readFileSync, existsSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  for (const c of ['stMeth', 'stV1', 'stStage']) assert.ok(COLUMNS.includes(c), c);
  const file = join(ROOT, 'screener/tests/fixtures/universe/index.json');
  if (existsSync(file)) {
    const st = supertraderColumns(JSON.parse(readFileSync(file, 'utf8')), screenerColumns);
    assert.ok(st.byTicker.size > 0);
    for (const x of st.byTicker.values()) {
      assert.ok(Array.isArray(x.stMeth) && x.stMeth.length > 0);
      assert.ok(x.stV1 === null || x.stV1.every((m) => x.stMeth.includes(m)));
      assert.ok(['CHART_CANDIDATE', 'CONFIRMED_RESEARCH_SETUP', 'MODELED_TRADE_PLAN'].includes(x.stStage));
    }
    assert.equal(st.meta.label, 'Research, keine Empfehlung');
  }
  assert.throws(() => supertraderColumns({ schema: 'falsch' }, screenerColumns), /SF_SCREENER_EXPORT_SCHEMA/);
});

test('Zahlungsdienstleister zeigen Finanzen, nicht Industrie (Audit 08.12.2026)', () => {
  assert.equal(sectorFromSic('7389'), 'industry', 'reine SIC-Abbildung bleibt (Vergleichsgruppen der Fundamentalanalyse)');
  for (const t of ['MA', 'V', 'PYPL', 'GPN']) assert.equal(sectorForIssuer('7389', t), 'fin', t);
  assert.equal(sectorForIssuer('7389', 'PAYX'), 'industry', 'Lohnabrechnung ist kein Zahlungsverkehr');
  assert.equal(sectorForIssuer('3674', 'NVDA'), 'tech');
});
