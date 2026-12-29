import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AKTIE_RANGE,aktieWindow,euroValue,euroShown,validateAktieChart} from '../aktie-page-qa.mjs';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const series = [['2026-01-02',10],['2026-01-05',11],['2026-02-02',12]];
function evidence(){
  const points = series.map(([date,close],i)=>({date,close,x:10+i*100,y:150-i*20}));
  return {label:'Max',pressed:'Max',viewBox:[0,0,390,300],points,
    linePaths:['M10.0 150.0 L110.0 130.0 L210.0 110.0'],fillPaths:['M10.0 150.0 L110.0 130.0 L210.0 110.0 L210.0 274.0 L10.0 274.0Z'],
    labels:[{text:'12',kind:'price',x:220,y:100,width:20,height:12},{text:'Jan 26',kind:'date',x:10,y:280,width:40,height:12},{text:'Feb 26',kind:'date',x:180,y:280,width:40,height:12}],
    since:'Maximum · seit 02.01.2026',layout:{width:390,height:300,documentWidth:390,viewportWidth:390}};
}
const latest = {date:'2026-02-02',close:12};

test('Aktienseite: jeder veroeffentlichte Tagesschluss genau einmal, an seiner Stelle, mit dem letzten kanonischen Kurs', () => {
  assert.deepEqual(validateAktieChart(evidence(),series,latest), {range:'Max',from:'2026-01-02',to:'2026-02-02',points:3,exactValues:true,dateLabels:['Jan 26','Feb 26'],since:'Maximum · seit 02.01.2026',passed:true});
  const cases = [
    [e=>{e.points[1].close=99;}, /RENDERED_APPROVED_POINT_MISMATCH/],
    [e=>{e.points[1].date='2026-01-06';}, /RENDERED_APPROVED_DATE_MISMATCH/],
    [e=>{e.points.pop();}, /RENDERED_POINT_COUNT_MISMATCH/],
    [e=>{e.pressed='1J';}, /RENDERED_RANGE_MISMATCH/],
    [e=>{e.linePaths=['M10.0 150.0 L210.0 110.0'];}, /LINE_OBSERVATION_OMISSION/],
    [e=>{e.linePaths=['M10.0 150.0 L110.0 140.0 L210.0 110.0'];}, /LINE_POINT_MISMATCH/],
    [e=>{e.linePaths=['MNaN 150 L110 130 L210 110'];}, /NONFINITE_SVG_PATH/],
    [e=>{e.linePaths=[];}, /EMPTY_LINE_PATH/],
    [e=>{e.labels[2].x=380;}, /AXIS_LABEL_CLIPPED_OR_INVALID/],
    [e=>{e.layout.documentWidth=500;}, /CHART_LAYOUT_OVERFLOW/],
  ];
  for (const [change, reason] of cases) { const e = evidence(); change(e); assert.throws(() => validateAktieChart(e,series,latest), reason); }
  assert.throws(() => validateAktieChart(evidence(),series,{date:'2026-02-02',close:13}), /LATEST_CANONICAL_MISMATCH/);
  /* Umgerechnete Titel (FX-Layer der Seite): Tage und Reihenfolge bleiben Pflicht. */
  const fx = evidence(); fx.points[1].close = 1.47;
  assert.equal(validateAktieChart(fx,series,latest,false).exactValues,false);
  fx.points[1].date = '2026-01-06'; assert.throws(() => validateAktieChart(fx,series,latest,false), /RENDERED_APPROVED_DATE_MISMATCH/);
});

test('Fenster und Kurs wie die Aktienseite (assets/vu-stock-sheet.js#windowOf, #money)', () => {
  const pts = [['2025-12-21',1],['2025-12-22',2],['2026-11-23',3],['2026-12-23',4],['2026-12-24',0]];
  assert.deepEqual(aktieWindow(pts,'1J'), [['2025-12-22',2],['2026-11-23',3],['2026-12-23',4]]);
  assert.deepEqual(aktieWindow(pts,'1M'), [['2026-11-23',3],['2026-12-23',4]]);
  assert.equal(aktieWindow(pts,'Max').length, 4, 'kein Wert <= 0');
  const sheet = readFileSync(new URL('../../../assets/vu-stock-sheet.js', import.meta.url), 'utf8');
  assert.match(sheet, /var DAYS = \{ "1W": 7, "1M": 31, "6M": 183, "1J": 366, "3J": 1096, "5J": 1827 \};/);
  assert.equal(AKTIE_RANGE['3M'], null); assert.equal(AKTIE_RANGE.MAX, 'Max');
  assert.equal(euroValue('482,60 €'), 482.6); assert.equal(euroValue('1.262 €'), 1262); assert.equal(euroValue('44,12\u00a0€'), 44.12); assert.equal(euroValue('$ 12'), null);
  assert.equal(euroShown(1262.2), 1262); assert.equal(euroShown(482.6049), 482.6);
});

test('Live-QAs pruefen Europa-Aktien auf /aktie/, nicht mehr auf der umgeleiteten Discover-Seite', () => {
  const global = src('global-live-qa.mjs'), pub = src('europe-public-live-qa.mjs'), cont = src('europe-continuity-live-qa.mjs');
  for (const s of [global, pub, cont]) {
    assert.doesNotMatch(s, /waitForURL\('\*\*\/#\/s\/EUROPE\//, 'die alte Adresse leitet auf /aktie/ um');
    assert.match(s, /waitForAktie\(page,/);
    assert.match(s, /validateAktieChart\(await captureAktieChart\(page,/);
  }
  assert.match(global, /\[data-ak-euheart\]/); assert.match(cont, /\[data-ak-euheart\]/); assert.match(pub, /\[data-ak-euheart\]/);
  assert.match(pub, /#ak-price'\)\.count\(\),0\)/, 'gesperrte Aktie: kein Kurs');
  assert.match(pub, /withheld\.length!==universe-admittedCount/, 'Universum aus dem Verzeichnis, nicht die alte Basis 449');
});
