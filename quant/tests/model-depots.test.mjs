// Quant-Musterdepots (scripts/quant/portfolio/model-depots.cjs): Rechenmodell vorwärts, öffentlicher Export.
import "../../scripts/quant/lib/frozen-data.mjs"; /* eingefrorener Datenstand (scripts/quant/lib/frozen-data.mjs, 22.11.2026) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = require('../../scripts/quant/portfolio/model-depots.cjs');
const MP = require('../../scripts/quant/portfolio/model-portfolios.cjs');
const EU = require('../../scripts/quant/portfolio/europe-depot-inputs.cjs');
const C = require('../engines/portfolio-construction.cjs');
const Identity = require('../../core/identity.js');
const Close = require('../engines/published-close.js');
const COMMITTED = join(ROOT, 'quant/data/product/model-depots-v1.json');
/* Eingefrorene Eingangsdaten (scripts/quant/portfolio/freeze-model-depots-fixture.mjs): der Erstlauf-Test prüft den Erzeuger,
   nicht den Tagesstand. Mit Live-Daten war er nur samstags nach dem Vollauf der langen Kursreihen grün (Befund O, 14.11.2026). */
const FIXTURE = join(ROOT, 'quant/tests/fixtures/model-depots/inputs.json.gz');
function frozenInputs(dir) {
  const fx = JSON.parse(gunzipSync(readFileSync(FIXTURE)));
  for (const [p, c] of Object.entries(fx.files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), c); }
  return fx;
}
const approved = () => readFileSync(join(ROOT, 'docs/PLAN_NEUSTART_2026-11.md'), 'utf8').includes(D.APPROVAL_MARKER);

function contract(doc) {
  assert.equal(doc.schemaVersion, D.SCHEMA);
  assert.equal(doc.label, 'Rechenmodell, kein echtes Geld');
  assert.equal(doc.legalNotice, 'modelPortfolio');
  assert.equal(doc.recommendation, false);
  assert.match(doc.liveStart, /^\d{4}-\d{2}-\d{2}$/); assert.ok(doc.asOf >= doc.liveStart);
  assert.deepEqual(doc.depots.map(d => d.profileId), D.PROFILES);
  /* Öffentliche Renditeaussage nur mit Owner-Freigabe; Backtest-Renditen nie. */
  const text = JSON.stringify(doc);
  assert.equal(/"(cagr|benchmarkCagr|excessCagr|totalReturn|equity)"/.test(text), false, 'Backtest-Kennzahlen im öffentlichen Export');
  if (!approved()) {
    assert.equal(doc.performance.state, 'AWAITING_OWNER_APPROVAL');
    assert.ok(doc.depots.every(d => d.nav === undefined && !('navInternal' in d)), 'Wertentwicklung ohne Freigabe');
  }
  for (const d of doc.depots) {
    assert.ok(d.rule && d.rule.length > 20, d.profileId + ' ohne Regel');
    if (d.positions.length) {
      assert.ok(d.positions.length >= 15 && d.positions.length <= 30, d.profileId + ' Titelzahl');
      const w = d.positions.reduce((s, p) => s + p.weight, 0);
      assert.ok(Math.abs(w - 1) < 1e-3, d.profileId + ' Gewichte ' + w);
      assert.ok(d.cash >= 0);
    }
    for (const p of d.positions) {
      /* Europa-Titel (Owner-Regel 22.12.2026): Identität über die securityId der Europa-Liste, Kurse in USD wie das Depot. */
      if (p.region === 'EUROPE') { assert.match(p.securityId, EU.EU_ID, p.ticker + ': Europa-Identität'); assert.equal(p.currency, 'USD'); }
      else assert.equal(Identity.securityIdForTicker(p.ticker), p.securityId, p.ticker + ': Identität');
      assert.ok(p.weight > 0 && p.weight <= 0.08 + 1e-9, p.ticker + ' Gewicht');
      assert.ok(p.entryPrice > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.since) && p.since >= doc.liveStart);
    }
    /* Protokoll: jede gehaltene Position hat ihren REIN-Eintrag, kein REIN ohne Kurs. */
    const ins = new Map(d.protocol.filter(e => e.action === 'REIN').map(e => [e.securityId + '|' + e.date, e]));
    for (const p of d.positions) assert.ok(ins.has(p.securityId + '|' + p.since), p.ticker + ' ohne Protokolleintrag');
    assert.ok(d.protocol.every(e => ['REIN', 'RAUS'].includes(e.action) && e.price > 0 && e.date >= doc.liveStart));
    for (let i = 1; i < d.protocol.length; i++) assert.ok(d.protocol[i].date >= d.protocol[i - 1].date, 'Protokoll zeitlich geordnet');
  }
}

test('Musterdepots: Erstlauf baut fünf Depots nach Regel, Aufnahmekurs = veröffentlichter Schluss, keine Wertentwicklung ohne Freigabe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'depots-'));
  try {
    const data = join(dir, 'data'), out = join(dir, 'model-depots.json');
    /* Lauftag = jüngster Tagesstand im Fixture (published-close#lastPoint liefert nur Reihen mit asOf <= today, ADR-002). */
    const { today } = frozenInputs(data);
    const doc = D.build({ out, today, dataRoot: data });
    contract(doc);
    assert.ok(doc.depots.every(d => d.decision.state === 'CONSTRUCTED' && d.protocol.every(e => e.action === 'REIN')));
    const p = doc.depots[0].positions[0];
    const series = JSON.parse(readFileSync(join(data, 'quant/data/market/discover-series', p.securityId + '.json'), 'utf8'));
    assert.equal(p.entryPrice, Close.lastPoint(series, today).close);

    /* Zweiter Lauf im selben Monat: nichts wird umgeschichtet, das Protokoll bleibt byte-gleich. */
    writeFileSync(out, JSON.stringify(doc));
    const same = D.build({ out, today, dataRoot: data });
    assert.ok(same.depots.every(d => !d.decision.due));
    assert.deepEqual(same.depots.map(d => d.protocol), doc.depots.map(d => d.protocol));

    /* Neuer Monat: Umschichtung nach Regel; frühere Einträge bleiben unverändert, abgegebene Titel stehen als RAUS. */
    const prev = JSON.parse(JSON.stringify(doc));
    for (const d of prev.depots) {
      d.lastRebalance = '2026-10-02';
      d.positions.push({ ticker: 'ZZZQ', securityId: Identity.securityIdForTicker('ZZZQ'), weight: 0.01, units: 1, since: d.lastRebalance, entryPrice: 10, entryDate: d.lastRebalance, lastPrice: 10, lastDate: d.lastRebalance, priceStale: false });
      d.protocol.unshift({ date: '2026-10-02', action: 'REIN', ticker: 'ZZZQ', securityId: Identity.securityIdForTicker('ZZZQ'), weight: 0.01, price: 10 });
    }
    prev.liveStart = '2026-10-02';
    writeFileSync(out, JSON.stringify(prev));
    const next = D.build({ out, today, dataRoot: data });
    for (const d of next.depots) {
      const old = prev.depots.find(x => x.profileId === d.profileId);
      assert.deepEqual(d.protocol.slice(0, old.protocol.length), old.protocol, d.profileId + ': Protokoll umgeschrieben');
      assert.ok(d.protocol.some(e => e.action === 'RAUS' && e.ticker === 'ZZZQ' && e.since === '2026-10-02'), d.profileId + ': RAUS fehlt');
      assert.ok(!d.positions.some(p => p.ticker === 'ZZZQ'));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Musterdepots: committeter Export erfüllt den Vertrag', { skip: !existsSync(COMMITTED) }, () => {
  contract(JSON.parse(readFileSync(COMMITTED, 'utf8')));
});

test('Musterdepots: nächster Umschichtungsmonat', () => {
  assert.equal(D.nextMonthFirst('2026-11'), '2026-12-01');
  assert.equal(D.nextMonthFirst('2026-12'), '2027-01-01');
});

test('Musterdepots-Seite: Bestand, Protokoll und Kennzeichnung; keine Rendite ohne Freigabe; unbekanntes Depot ehrlich', () => {
  globalThis.VUUI = require('../../assets/vu-ui.js');
  delete require.cache[require.resolve('../musterdepots/depots.js')];
  const P = require('../musterdepots/depots.js');
  const pos = (t, w) => ({ ticker: t, securityId: Identity.securityIdForTicker(t), weight: w, units: 1, since: '2026-11-05', entryPrice: 100, entryDate: '2026-11-05', lastPrice: 150, lastDate: '2026-11-20' });
  const depot = { profileId: 'garp', name: 'GARP', rule: 'Kauft wachsende Firmen mit guter Qualität, die im Vergleich noch günstig bewertet sind.', positions: [pos('AAA', 0.6), pos('BBB', 0.4)],
    protocol: [{ date: '2026-11-05', action: 'REIN', ticker: 'AAA', weight: 0.6, price: 100 }, { date: '2026-11-05', action: 'REIN', ticker: 'BBB', weight: 0.4, price: 100 }, { date: '2026-12-03', action: 'RAUS', ticker: 'CCC', since: '2026-11-05', price: 90 }],
    lastRebalance: '2026-12-03', nextRebalance: '2027-01-01', invested: 1, cash: 0 };
  const doc = { schemaVersion: 'model-depots-1.0.0', label: 'Rechenmodell, kein echtes Geld', recommendation: false, liveStart: '2026-11-05', asOf: '2026-12-03', rules: { engine: 'portfolio-backtest-1.1.0', costsBpsPerSide: 6 },
    performance: { state: 'AWAITING_OWNER_APPROVAL' }, depots: [depot] };
  assert.equal(P.validate(doc), null);
  assert.equal(P.validate({ ...doc, recommendation: true }), 'SCHEMA');
  const over = P.render(doc, ''), det = P.render(doc, '#/garp');
  for (const html of [over, det]) {
    assert.ok(html.includes('Rechenmodell, kein echtes Geld'));
    assert.ok(html.includes('erscheint hier nach der Freigabe'), 'Wertentwicklung ohne Freigabe sichtbar');
    assert.equal(/\+50|50,0 %|Rendite von|seit Aufnahme/.test(html), false, 'Veränderung je Position gezeigt');
  }
  /* App-Konzept 2 (16.11.2026): Aktien führen über die Vorschau (data-vu-stock) auf die gemeinsame Aktienseite. */
  for (const x of ['/aktie/#/AAA', 'data-vu-stock="AAA"', '60,0 %', '05.11.2026']) assert.ok(det.includes(x), x);
  assert.match(det, /100,00\s\$/, 'Aufnahmekurs');
  assert.ok(det.includes('Umschichtung 03.12.2026') && det.includes('− CCC'));
  assert.deepEqual(P.groupedLog(depot).map(g => g.date), ['2026-12-03', '2026-11-05']);
  assert.ok(P.render(doc, '#/gibtsnicht').includes('gibt es nicht'));
  const pub = P.render({ ...doc, performance: { state: 'PUBLISHED' }, depots: [{ ...depot, nav: [['2026-11-05', 1], ['2026-12-03', 1.021]]}] }, '#/garp');
  assert.ok(pub.includes('Wertentwicklung ab Live-Start') && pub.includes('+2,1 %'));
  /* Owner-Freigabe 06.11.2026: mit PUBLISHED auch die Veränderung je Position seit Aufnahme (Schluss heute gegen Aufnahmekurs), immer mit Kennzeichnung. */
  assert.ok(/\+50,00? %/.test(pub) && pub.includes('Rechenmodell, kein echtes Geld') && pub.includes('Veränderung seit Aufnahme'));
  assert.equal(/cagr|Backtest-Rendite/i.test(pub), false);
  /* Volle Namen, sobald die Namensliste da ist; das Kürzel steht klein darunter. */
  P.NAMES.AAA = 'Alpha Corp'; assert.ok(P.render(doc, '#/garp').includes('Alpha Corp')); delete P.NAMES.AAA;
});

/* Europa in den Musterdepots (Owner-Regel 22.12.2026): dieselben Regeln wie US, keine Sonderbehandlung, wirksam erst ab der
   nächsten Umschichtung. Eingespielte Europa-Eingaben (a.europe) statt Live-Daten: Kopien echter US-Titel des Fixtures unter
   Europa-Kennung, also mit denselben Faktoren; die Auswahl entscheidet allein die unveränderte Regel. */
function europeFrom(data, today, n) {
  const bench = D.weeklySpy(today, data), decisionDate = bench.points.at(-1)[0];
  const panel = MP.buildPanel({ window: [bench.points[0][0], decisionDate], benchmark: bench, dataRoot: data });
  const src = panel.securities.filter(s => s.bundle).slice(0, n);
  const byId = new Map(), securities = [], map = new Map();
  src.forEach((s, i) => {
    const id = 'ref_AEU' + i + '_DE_XETR';
    securities.push({ ...s, id, mic: 'XETR', region: 'EUROPE' }); map.set(id, s.id);
    byId.set(id, { securityId: id, ticker: 'AEU' + i + '.DE', name: 'Europa ' + i, region: 'EUROPE', mic: 'XETR', currency: 'EUR' });
  });
  const closeOf = (id, t) => {
    const f = join(data, 'quant/data/market/discover-series', map.get(id) + '.json');
    const c = existsSync(f) ? Close.lastPoint(JSON.parse(readFileSync(f, 'utf8')), t) : null;
    return c ? { close: c.close, date: c.date, currency: 'USD', local: { close: c.close / 1.1, unit: 'EUR' }, fxRate: 1.1 } : null;
  };
  const sectorOf = new Map([...panel.securities, ...securities].map(x => [x.id, x.sector]));
  return { state: 'LOADED', securities, byId, counts: { universe: n, eligible: n, inPanel: n }, isEurope: id => map.has(id), closeOf, sectorOf };
}

test('Musterdepots Europa: Kandidaten nach derselben Regel; Grenzen gelten über alle Regionen; Rückwirkung keine', () => {
  const dir = mkdtempSync(join(tmpdir(), 'depots-eu-'));
  try {
    const data = join(dir, 'data'), out = join(dir, 'model-depots.json');
    const { today } = frozenInputs(data);
    const none = { state: 'OFF', securities: [], byId: new Map(), counts: { universe: 0, eligible: 0, inPanel: 0 }, isEurope: () => false, closeOf: () => null };
    const us = D.build({ out, today, dataRoot: data, europe: none });
    const europe = europeFrom(data, today, 400);
    const eu = D.build({ out, today, dataRoot: data, europe });
    contract(eu);
    assert.equal(eu.rules.europe.rule, 'SAME_RULES_AS_US_NO_SPECIAL_TREATMENT');
    assert.equal(eu.rules.europe.valuation, 'USD_ECB_REFERENCE_RATE_OF_THE_DAY');
    for (const d of eu.depots) {
      const u = us.depots.find(x => x.profileId === d.profileId);
      /* Dieselbe Entscheidung über ein größeres Universum: die eingespielten Titel kommen hinzu (soweit sie die Historienregel erfüllen). */
      assert.ok(d.decision.universe > u.decision.universe && d.decision.universe <= u.decision.universe + europe.securities.length, d.profileId + ': Universum');
      /* Branchen- und Titelgrenze über alle Regionen zusammen. */
      const bySector = {};
      for (const p of d.positions) {
        const k = europe.sectorOf.get(p.securityId);
        assert.ok(k, p.ticker + ' ohne Branche');
        bySector[k] = (bySector[k] || 0) + p.weight;
        assert.ok(p.weight <= C.STANDARD.maxPositionWeight + 1e-9);
      }
      for (const [k, w] of Object.entries(bySector)) assert.ok(w <= C.STANDARD.maxSectorWeight + 1e-6, d.profileId + ' ' + k + ' ' + w);
      for (const p of d.positions.filter(x => x.region === 'EUROPE')) {
        assert.equal(p.originalCurrency, 'EUR'); assert.equal(p.mic, 'XETR'); assert.ok(p.name);
        assert.equal(p.entryPrice, europe.closeOf(p.securityId, today).close, 'Aufnahmekurs = Schluss in USD');
        assert.ok(d.protocol.some(e => e.action === 'REIN' && e.securityId === p.securityId && e.region === 'EUROPE'));
      }
    }
    /* Mit gleichen Faktoren wie US-Titel werden Europa-Titel auch gewählt (keine Sonderbehandlung in die eine oder andere Richtung). */
    assert.ok(eu.depots.some(d => d.positions.some(p => p.region === 'EUROPE')), 'kein Europa-Titel gewählt');

    /* Rückwirkung: ein laufender Monat mit US-Bestand bleibt mit Europa-Eingaben unverändert (Bestand, Kurse, Protokoll). */
    writeFileSync(out, JSON.stringify(us));
    const same = D.build({ out, today, dataRoot: data, europe });
    for (const d of same.depots) {
      const u = us.depots.find(x => x.profileId === d.profileId);
      assert.equal(d.decision.due, false);
      assert.deepEqual(d.positions, u.positions, d.profileId + ': Bestand geändert');
      assert.deepEqual(d.protocol, u.protocol, d.profileId + ': Protokoll geändert');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Musterdepots Europa: Geschäftszahlen in USD zum Kurs des Stichtags, Aktienzahl verwässert, ohne Kurs keine Zahlen', () => {
  const fx = { regionSeries: (pts, unit, region) => (region === 'US' && unit === 'EUR' ? { available: true, displayCurrency: 'USD', points: pts.map(p => [p[0], p[1] * 1.1]) } : { available: false, points: [] }) };
  const doc = { schema: 'vu-consumer-fundamentals-1.0.0', currency: 'EUR', securityIds: ['ref_AEU0_DE_XETR'], columns: ['fy', 'fp', 'end', 'v', 'filed', 'accn', 'derived'],
    annual: { revenue: [[2025, 'FY', '2025-12-31', 100, '2026-03-01', null, 0]], net_income: [[2025, 'FY', '2025-12-31', 10, '2026-03-01', null, 0]],
      diluted_weighted_average_shares: [[2025, 'FY', '2025-12-31', 50, '2026-03-01', null, 0]] } };
  const b = EU.usdBundle(doc, '2026-12-18', fx);
  assert.ok(Math.abs(b.annual.revenue[0][3] - 110) < 1e-9 && Math.abs(b.annual.net_income[0][3] - 11) < 1e-9);
  assert.equal(b.annual.diluted_weighted_average_shares[0][3], 50, 'Aktienzahl ist kein Geldbetrag');
  assert.deepEqual(b.annual.shares_outstanding, doc.annual.diluted_weighted_average_shares);
  assert.equal(b.annual.revenue[0][4], '2026-03-01', 'Veröffentlichungsdatum unverändert');
  assert.equal(b.reportingCurrency, 'EUR'); assert.equal(b.fxToUsd, 1.1);
  assert.equal(EU.usdBundle({ ...doc, currency: 'SEK' }, '2026-12-18', fx), null, 'ohne FX keine Zahlen');
  assert.equal(EU.usdBundle({ ...doc, currency: null }, '2026-12-18', fx), null);
  assert.deepEqual(EU.toUsd(fx, [['2026-12-18', 2]], 'EUR'), [['2026-12-18', 2.2]]);
  assert.equal(EU.toUsd(fx, [['2026-12-18', 2]], 'NOK'), null);
});

test('Musterdepots-Seite: Europa-Titel führen über die securityId auf die Aktienseite', () => {
  globalThis.VUUI = require('../../assets/vu-ui.js');
  delete require.cache[require.resolve('../musterdepots/depots.js')];
  const P = require('../musterdepots/depots.js');
  const p = { ticker: 'SAP.DE', securityId: 'ref_SAP_DE_XETR', region: 'EUROPE', name: 'SAP SE', currency: 'USD', weight: 0.05, units: 1, since: '2027-01-02', entryPrice: 200, entryDate: '2027-01-02', lastPrice: 210, lastDate: '2027-01-09' };
  const depot = { profileId: 'garp', name: 'GARP', rule: 'Kauft wachsende Firmen mit guter Qualität, die im Vergleich noch günstig bewertet sind.', positions: [p],
    protocol: [{ date: '2027-01-02', action: 'REIN', ticker: 'SAP.DE', securityId: 'ref_SAP_DE_XETR', region: 'EUROPE', name: 'SAP SE', weight: 0.05, price: 200 }], lastRebalance: '2027-01-02', nextRebalance: '2027-02-01', invested: 1, cash: 0 };
  const det = P.render({ schemaVersion: 'model-depots-1.0.0', label: 'Rechenmodell, kein echtes Geld', recommendation: false, liveStart: '2026-11-05', asOf: '2027-01-09', rules: {}, performance: { state: 'AWAITING_OWNER_APPROVAL' }, depots: [depot] }, '#/garp');
  assert.ok(det.includes('/aktie/#/ref_SAP_DE_XETR') && det.includes('SAP SE') && det.includes('data-vu-stock-region="EUROPE"'));
  assert.equal(det.includes('/aktie/#/SAP.DE'), false);
});
