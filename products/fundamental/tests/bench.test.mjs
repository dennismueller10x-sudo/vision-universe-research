/* Chart-Baukasten (fundamental/engine/bench.js): Zeitachse, Vergleich, Sätze, Story, Adresse. Regeln: docs/FUNDAMENTAL.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const B = require('../../../fundamental/engine/bench.js'), C = require('../../../fundamental/engine/catalog.js'), M = require('../../../fundamental/engine/model.js');
const text = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

/* Künstliche Aktie: Werte je Kennzahl als [[Ende, Wert], …]; seriesOf liest sonst das Buch aus catalog.js. */
const fake = (t, data, o = {}) => ({ t, n: o.n || t, cur: o.cur || 'USD', ok: true, price: (o.price || []).map(([d, v]) => ({ x: Date.parse(d), v })),
  rows: (m, per) => per === 'a' ? (data[m] || []).map(([end, v]) => { const b = B.bucket(end, 'a'); return { b, x: (b.a + b.b) / 2, v, l: end.slice(0, 4), end }; }) : [] });
const years = (vals, md = '12-31', y0 = 2020) => vals.map((v, i) => [`${y0 + i}-${md}`, v]);
const sel = (q) => B.parse(q);

test('Zeitachse: ein Geschäftsjahr steht im Kalenderjahr seiner Mitte', () => {
  const y = (end) => B.bucketLabel(B.bucket(end, 'a').a, 'a');
  assert.equal(y('2026-01-25'), '2025'); assert.equal(y('2025-11-02'), '2025'); assert.equal(y('2025-12-31'), '2025'); assert.equal(y('2026-09-26'), '2026');
  assert.equal(B.bucketLabel(B.bucket('2026-01-25', 'q').a, 'q'), 'Q4 2025');
});

test('Adresse: hin und zurück, Grenzen, unbekannte Angaben fallen weg', () => {
  const q = 'f=NVDA~AMD~BRK-B&k=revenue.b.k~pe.l&z=5&v=eins';
  assert.equal(B.query(B.parse(q)), q);
  const s = B.parse('f=a~b~c~d~e~a&k=revenue~quatsch~constructor~pe.b~net_margin.s&z=99');
  assert.equal(s.f.length, B.MAX_FIRMS); assert.deepEqual(s.p.map((p) => p.m), ['revenue', 'pe', 'net_margin']);
  assert.equal(s.p[1].f, 'line', 'Bewertung nur als Linie'); assert.equal(s.p[2].f, 'bar', 'Quoten nicht stapelbar'); assert.equal(s.z, '10');
  assert.equal(B.parse(''), null); assert.equal(B.parse('f=<img>'), null); assert.equal(B.parse('f=%E0%A4%A'), null);
  for (const t of B.TEMPLATES) assert.equal(B.query(B.parse(t.q)), t.q, t.n);
  assert.deepEqual(M.parseRoute('#/baukasten/chart?' + q), { view: 'bench', query: q });
  assert.equal(M.parseRoute('#/baukasten').view, 'bench');
});

test('Kennzahlen: je Aktie gerechnete Werte bleiben draußen, Werte kommen unverändert aus seriesOf', () => {
  for (const m of ['eps_diluted', 'dividends_per_share', 'shares_outstanding', 'piotroski_f', 'peg']) assert.ok(!B.DEFS[m], m);
  const book = { currency: 'USD' }, was = C.seriesOf;
  try { C.seriesOf = () => [{ label: 'GJ 2025', end: '2025-12-31', v: 7 }, { label: 'GJ 2024', end: '2024-12-31', v: null }]; assert.deepEqual(B.firm('X', 'X', book, null).rows('revenue', 'a').map((r) => r.v), [7]); } finally { C.seriesOf = was; }
});

test('Wachstum vergleicht nur gemeinsame Zeiträume; zwei Aktien im Komparativ', () => {
  const D = { A: fake('A', { revenue: years([10, 20, 40]) }), B: fake('B', { revenue: years([50, 60], '12-31', 2021) }), C: fake('C', { revenue: years([10, 10, 8]) }) };
  const two = B.model(sel('f=A~C&k=revenue.b'), D).finding('revenue');
  assert.equal(two.text, 'A wächst beim Umsatz, C schrumpft.'); assert.equal(two.rows[0].s, '×4,0');
  const short = B.model(sel('f=A~B&k=revenue.b'), D);
  assert.equal(short.common('revenue').ks.length, 2); assert.equal(short.finding('revenue').kind, 'latest', 'zwei gemeinsame Jahre reichen nicht');
});

test('Verluste: kein Wachstumsfaktor, aber die Story zeigt sie', () => {
  const D = { A: fake('A', { net_income: years([-5, 3, 4, -2]) }), B: fake('B', { net_income: years([2, 3, 4, 5]) }) }, S = sel('f=A~B&k=net_income.b'), m = B.model(S, D);
  assert.equal(m.finding('net_income').kind, 'latest');
  const race = m.story().find((s) => s.kind === 'bk-race');
  assert.equal(race.loss, true); assert.match(B.RENDER['bk-race'](race), /is-neg.*Gestrichelt: Minus/s);
});

test('Verschiedene Berichtswährungen stehen nicht nebeneinander', () => {
  const D = { A: fake('A', { revenue: years([1, 2, 3]), net_margin: years([.1, .1, .1]) }), E: fake('E', { revenue: years([1, 2, 3]), net_margin: years([.2, .2, .2]) }, { cur: 'EUR' }) }, m = B.model(sel('f=A~E&k=revenue.b'), D);
  assert.equal(m.pts('E', 'revenue').length, 0); assert.equal(m.pts('E', 'net_margin').length, 3);
  assert.equal(B.model(sel('f=E&k=revenue.b'), D).fmt('money', 2e9), '2,0 Mrd. €');
});

test('Kurs: mehrere Aktien ab dem ersten gemeinsamen Datum = 100', () => {
  const D = { A: fake('A', {}, { price: [['2024-01-05', 50], ['2025-01-03', 100], ['2026-01-02', 200]] }), B: fake('B', {}, { price: [['2025-01-03', 10], ['2026-01-02', 15]] }) };
  assert.deepEqual(B.model(sel('f=A~B&k=price.l'), D).prices().s.map((s) => s.p.map((p) => p.v)), [[100, 200], [100, 150]]);
});

test('Ein Schaubild: Start im ersten Zeitraum, in dem alle Zahlen positiv sind; Wachstumsraten bleiben draußen', () => {
  const D = { A: fake('A', { revenue: years([10, 20, 40]), net_income: years([-1, 2, 4]), revenue_growth: years([.1, .2, .3]) }) }, ix = B.model(sel('f=A&k=revenue.b~net_income.b~revenue_growth.b'), D).indexed();
  assert.equal(ix.base, '2021'); assert.deepEqual(ix.off, ['revenue_growth']); assert.deepEqual(ix.series.map((s) => s.p.map((p) => p.v)), [[100, 200], [100, 200]]);
});

test('Story: baut sich aus der Auswahl, fragt höchstens einmal, verrät die Antwort nicht, verlinkt die Firmen-Reels', () => {
  const price = [['2020-01-03', 10], ['2022-12-30', 30]], data = (k) => ({ revenue: years([10, 20, 10 * k]), net_income: years([1, 2, k]), net_margin: years([.1, .1, -.1 * k]), pe: years([10, 20, 30]) });
  const D = { A: fake('A', data(4), { price, n: 'Alpha' }), 'BRK-B': fake('BRK-B', data(9), { price, n: 'B & <b>Co</b>' }) };
  for (const q of ['f=A&k=revenue.b.k~pe.l', 'f=A~BRK-B&k=revenue.b.k~net_income.b~net_margin.l~pe.l', 'f=A~BRK-B&k=pe.l']) {
    const S = sel(q), r = B.reel(S, D), k = r.scenes.map((s) => s.kind);
    assert.equal(k[0], 'bk-cover'); assert.equal(k[k.length - 1], 'bk-karte'); assert.ok(k.filter((x) => x === 'bk-guess').length === (S.f.length > 1 ? 1 : 0), q);
    if (S.f.length > 1) assert.match(r.scenes[0].hook, /\?/, 'Titel stellt die Frage');
    for (const s of r.scenes) { assert.ok(s.name && s.theme && typeof s.dur === 'number', s.kind); const h = B.RENDER[s.kind](s, { open: null }, r); assert.ok(!/<b>Co|undefined|NaN/.test(h), s.kind + h); }
    const g = r.scenes.find((s) => s.kind === 'bk-guess'); if (g) { assert.ok(!B.RENDER['bk-guess'](g, { open: null }).includes(g.answer)); assert.match(B.RENDER['bk-guess'](g, { open: 0 }), /is-best/); }
    const end = B.RENDER['bk-karte'](r.scenes[r.scenes.length - 1]); for (const [t] of S.f) assert.ok(end.includes(`href="/aktie/#/${t}/reel"`)); assert.match(end, /Keine Anlageempfehlung/);
  }
  assert.ok(!B.reel(sel('f=A&k=revenue.b'), D).scenes.some((s) => s.kind === 'bk-zeit'), 'Zeitreise nur mit Kurs');
  const R = { RENDER: {} }; B.register(R); assert.ok(R.RENDER['bk-cover']);
});

test('Player und Ansicht laden erst bei Bedarf und in der Fassung der Aktienseite', () => {
  const app = text('fundamental/app.js'), stock = text('aktie/index.html'), html = text('fundamental/index.html');
  for (const f of ['reel.js', 'reel.css']) { const v = app.match(new RegExp('/aktie/' + f.replace('.', '\\.') + '\\?v=\\d+'))[0]; assert.ok(stock.includes(v), v); }
  assert.ok(!/bench|reel/.test(html));
});
