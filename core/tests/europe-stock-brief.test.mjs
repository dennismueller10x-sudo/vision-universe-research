/* core/europe-stock-brief.js: eine Europa-Aktie in Kurzform für Insights, Reels und die KI.
   Auflösung (Kürzel mit Suffix, Name, nie die US-Notierung ohne Suffix), Euro, DAX-Vergleich als Durchschnitt der DAX-Werte
   (nicht der Indexstand), ehrliches „keine Daten“. Feste Zeilen, kein Netz, keine Produktionsdaten werden geschrieben. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../europe-stock-brief.js');

const row = (ticker, name, extra) => ({ securityId: 'ref_' + ticker.replace('.', '_') + '_X', ticker, name, country: 'DE', mic: 'XETR', currency: 'EUR', asOf: '2026-12-18',
  indexes: ['DAX'], href: '/discover/#/s/EUROPE/ref_' + ticker.replace('.', '_') + '_X', price: 100, r1m: 1, r3m: 2, r6m: 3, r1y: 10, fromHigh52w: -5, ...extra });
const rows = [
  row('ALV.DE', 'Allianz SE', { price: 463.1, r1m: 1.22, r1y: 18.9 }),
  row('SAP.DE', 'SAP SE', { price: 187.2, r1m: 0.1, r1y: -10.34, indexes: ['DAX', 'TecDAX'] }),
  row('DBK.DE', 'DEUTSCHE BANK AKTIENGESELLSCHAFT', { r1y: 40 }),
  row('SIE.DE', 'Siemens Aktiengesellschaft', { r1y: 5 }),
  row('BAS.DE', 'BASF SE', { r1y: -2 }),
  row('RHM.DE', 'Rheinmetall AG', { r1y: 30, r1m: null }),
  row('NESN.SW', 'NESTLÉ S.A.', { country: 'CH', mic: 'XSWX', currency: 'CHF', indexes: ['SMI'], price: 85.09 }),
  row('NOVN.SW', 'Novartis AG', { country: 'CH', mic: 'XSWX', currency: 'EUR', originalCurrency: 'CHF', indexes: ['SMI'], price: 90 }),
];
const doc = { asOf: '2026-12-19', source: { provider: 'FISCAL_AI' }, hook: { text: 'Der Gewinn wächst schneller als der Umsatz.' },
  geschaeftszahlen: { status: 'CALCULATED', einheit: 'eur_m', umsatzTTM: 39387, gewinnTTM: 8207, umsatzWachstum: 0.0793, gewinnWachstum: 0.1589, marge: 0.2084, kgv: 26.59, kgvStatus: 'CALCULATED', dividendenRendite: 0.0125, dividendenRenditeStatus: 'CALCULATED', zeitraum: { durch: 'FY2026Q3' } },
  fundamentals: { available: true, units: { revenue: 'EUR' }, ttmThrough: 'FY2026Q3', valuation: { marketCap: { value: 2.2e11 } },
    compare: { rows: [{ metric: 'revenue', then: { fy: 2015, value: 20.8e9 }, now: { fy: 2025, value: 36.8e9 }, change: { pct: 0.7698, cagr: 0.0587 } }] } },
  metrics: { f_fcfMargin: 0.2287 } };

test('Auflösung: Kürzel mit Suffix, Firmenname mit und ohne Akzent, Kürzel ohne Suffix nur auf Wunsch', () => {
  const ix = B.indexRows(rows);
  assert.equal(B.resolve(ix, 'ALV.DE').ticker, 'ALV.DE');
  assert.equal(B.resolve(ix, 'alv.de').ticker, 'ALV.DE');
  assert.equal(B.resolve(ix, 'Allianz').ticker, 'ALV.DE');
  assert.equal(B.resolve(ix, 'ALLIANZ').ticker, 'ALV.DE');
  assert.equal(B.resolve(ix, 'Nestle').ticker, 'NESN.SW');
  assert.equal(B.resolve(ix, 'Nestlé').ticker, 'NESN.SW');
  assert.equal(B.resolve(ix, 'Deutsche Bank').ticker, 'DBK.DE');
  assert.equal(B.resolve(ix, 'ref_SAP_DE_X').ticker, 'SAP.DE');
  assert.equal(B.resolve(ix, 'ALV'), null, 'Kürzel ohne Suffix nur mit allowBare (US-Notierungen gehen beim Aufrufer vor)');
  assert.equal(B.resolve(ix, 'ALV', { allowBare: true }).ticker, 'ALV.DE');
  assert.equal(B.resolve(ix, 'XYZ.DE'), null);
  assert.equal(B.resolve(ix, 'ab'), null, 'zu kurze Namen lösen nichts auf');
});

test('Leitindex: DAX für deutsche Werte, sonst national; Vergleich als gleich gewichteter Durchschnitt, nicht der Indexstand', () => {
  assert.equal(B.referenceIndex(rows[0]), 'DAX');
  assert.equal(B.referenceIndex({ country: 'FR', indexes: ['CAC 40', 'EURO STOXX 50'] }), 'CAC 40');
  assert.equal(B.referenceIndex({ country: 'DE', indexes: [] }), 'DAX');
  assert.equal(B.referenceIndex({ country: 'PL', indexes: [] }), null);
  const ref = B.reference(rows, 'DAX');
  assert.equal(ref.members, 6);
  assert.equal(ref.r1y, Math.round((18.9 - 10.34 + 40 + 5 - 2 + 30) / 6 * 100) / 100);
  assert.equal(ref.r1mCount, 5, 'fehlende Werte zählen nicht als null');
  assert.match(ref.method, /gleich gewichtet \(nicht der Indexstand\)/);
  const smi = B.reference(rows, 'SMI');
  assert.equal(smi.available, false, 'unter fünf Werten kein Vergleich');
  assert.equal(smi.reason, 'keine Daten');
});

test('Kurzform: Euro, Geschäftszahlen ohne Anbieternamen, Sätze ohne Empfehlung; fehlende Zahlen heißen „keine Daten“', () => {
  const b = B.brief(rows[1], doc, rows);
  assert.equal(b.inEuro, true);
  assert.equal(b.fundamentals.revenueTTM, 39387e6);
  assert.equal(b.fundamentals.pe, 26.59);
  assert.equal(b.fundamentals.source, 'Unternehmensberichte über einen lizenzierten Datenanbieter');
  assert.equal(b.fundamentals.revenue.toFy, 2025);
  assert.deepEqual(b.missing, []);
  const text = B.sentences(b).join(' ');
  assert.match(text, /^SAP schloss am 18\.12\.2026 bei 187,20 €\./);
  assert.match(text, /DAX-Werte im Schnitt/);
  assert.match(text, /39,4 Mrd\. €/);
  assert.doesNotMatch(text, /kauf|empfehl|kursziel/i);

  const n = B.brief(rows[6], null, rows);
  assert.equal(n.inEuro, false);
  assert.deepEqual(n.missing, ['Geschäftszahlen', 'Indexvergleich']);
  const nt = B.sentences(n).join(' ');
  assert.match(nt, /^Nestlé schloss .* 85,09 CHF \(Börsenwährung; Umrechnung in Euro derzeit nicht möglich\)/);
  assert.match(nt, /Geschäftszahlen: keine Daten\./);
  assert.match(nt, /Vergleich mit dem SMI: keine Daten\./);
  assert.match(B.sentences(B.brief(rows[7], null, rows))[0], /umgerechnet aus CHF/);
  assert.equal(B.shortName('DEUTSCHE BANK AKTIENGESELLSCHAFT'), 'Deutsche Bank');
  assert.equal(B.shortName('Dr. Ing. h.c. F. Porsche AG'), 'Dr. Ing. h.c. F. Porsche');
  assert.equal(B.money(null, 'EUR'), 'keine Daten');
  assert.equal(B.money(1.23e12, 'EUR'), '1,23 Bio. €');
});

test('Gleiche Engine im Browser: UMD unter VUCore.EuropeStockBrief, ohne Abhängigkeiten', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const src = readFileSync(new URL('../europe-stock-brief.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /require\(/);
  const ctx = { }; ctx.globalThis = ctx; vm.runInNewContext(src, ctx);
  assert.equal(typeof ctx.VUCore.EuropeStockBrief.brief, 'function');
});

/* DAX-Vergleich über den ETF-Proxy (Owner 20.12.2026): dieselbe Funktion wie die Aktienseite (europe-detail.js#benchmarkComparison). */
const Detail = require('../../discover/engines/europe-detail.js');
function reihe(von, tage, start, schritt) {
  const out = []; let t = Date.parse(von + 'T00:00:00Z'), v = start;
  while (out.length < tage) { const d = new Date(t), w = d.getUTCDay(); if (w && w < 6) { out.push([d.toISOString().slice(0, 10), Math.round(v * 1e4) / 1e4]); v *= 1 + schritt(out.length); } t += 86400000; }
  return out;
}

test('DAX-Vergleich: aus row.dax wie die Aktienseite, sonst Ersatz mit Beschriftung; fehlt die Rechenfunktion, kein Vergleich', () => {
  const aktie = reihe('2025-06-02', 400, 100, (i) => (i % 2 ? 0.004 : -0.002)), dax = { benchmark: 'DAX', to: '2026-12-18', points: reihe('2025-06-02', 400, 200, (i) => (i % 3 ? 0.001 : -0.001)) };
  assert.equal(B.daxComparison(aktie, dax, {}), null, 'ohne benchmarkComparison kein Vergleich');
  assert.equal(B.daxComparison(aktie, null, Detail), null, 'ohne dax.json kein Vergleich');
  assert.equal(B.daxComparison(aktie, { benchmark: 'SMI', points: dax.points }, Detail), null);
  if (typeof Detail.benchmarkComparison === 'function') {
    const c = B.daxComparison(aktie, dax, Detail), seite = Detail.benchmarkComparison(aktie, dax.points);
    assert.equal(c.rel1y, Math.round((Math.exp(seite.metrics.relativeStrength12M) - 1) * 1e4) / 100, 'dieselbe Zahl wie „Gegenüber dem DAX … in 12 Monaten“');
    assert.equal(c.r1y, Math.round(Detail.metricsFromCloses(dax.points.filter((p) => p[0] <= aktie.at(-1)[0])).metrics.return12M * 1e4) / 100);
    assert.equal(c.beta1y, seite.metrics.beta1Y);
  }
  /* Kurzform: row.dax hat Vorrang vor dem Ersatz, Sätze wie die Aktienseite. */
  const mitDax = { ...rows[0], dax: { asOf: '2026-12-18', r1m: 2.1, r3m: 4, r6m: 5, r1y: 12.5, rel1m: -0.9, rel3m: 1, rel6m: 2, rel1y: 5.69, beta1y: 0.83 } };
  const b = B.brief(mitDax, doc, rows);
  assert.equal(b.reference.kind, 'DAX_ETF_PROXY');
  assert.equal(b.reference.index, 'DAX');
  assert.match(b.reference.method, /EXS1/);
  const s = B.sentences(b).join(' ');
  assert.match(s, /Zum Vergleich der DAX \(über den ETF EXS1\): \+2,1 % in einem Monat, \+12,5 % in einem Jahr\./);
  assert.match(s, /Gegenüber dem DAX \+5,7 % in 12 Monaten, Beta 0,83\./);
  assert.doesNotMatch(s, /im Schnitt/);
  /* Nicht-deutsche Werte vergleichen ebenfalls mit dem DAX, wenn der Proxy da ist (Owner: Vergleichsindex für alle Europa-Titel). */
  assert.equal(B.brief({ ...rows[6], dax: mitDax.dax }, null, rows).reference.index, 'DAX');
  /* Ohne row.dax bleibt der Ersatz mit seiner Beschriftung. */
  const ohne = B.brief(rows[0], doc, rows);
  assert.notEqual(ohne.reference.kind, 'DAX_ETF_PROXY');
  assert.match(ohne.reference.method, /gleich gewichtet \(nicht der Indexstand\)/);
});

test('Börsenwert in der Kurswährung aus der Bewertung (AstraZeneca: Bericht USD, Börsenwert GBP), Einheit gbp_m', () => {
  const azn = { asOf: '2026-12-20', source: { provider: 'FISCAL_AI' },
    geschaeftszahlen: { status: 'CALCULATED', einheit: 'gbp_m', berichtswaehrung: 'USD', umsatzTTM: 56000, gewinnTTM: 8000, kgvStatus: 'CALCULATED', kgv: 24.7 },
    fundamentals: { available: true, units: { revenue: 'USD' }, valuation: { marketCap: { value: 213.2e9, currency: 'GBP' } } } };
  const f = B.fundamentals(azn);
  assert.equal(f.currency, 'USD', 'Umsatz und Gewinn in der Berichtswährung');
  assert.equal(f.marketCapCurrency, 'GBP');
  assert.equal(f.marketCap, 213.2e9);
  assert.equal(f.revenueTTM, 56000e6, 'gbp_m ist eine bekannte Einheit (Faktor Mio.)');
  /* Datei vor dem Reindex: Börsenwert ohne Währung -> Kurswährung der Einheit */
  const alt = JSON.parse(JSON.stringify(azn)); delete alt.fundamentals.valuation.marketCap.currency; alt.geschaeftszahlen.einheit = 'gbx_m';
  assert.equal(B.fundamentals(alt).marketCapCurrency, 'GBP');
  assert.equal(B.fundamentals(doc).marketCapCurrency, 'EUR');
  assert.equal(B.fundamentals({ geschaeftszahlen: { status: 'CALCULATED', einheit: 'pln_m', umsatzTTM: 1 }, fundamentals: { available: true, units: {} } }).revenueTTM, 1e6);
});

test('Module für die KI: Quant Score oder sein Grund, Technical-Regel des Moduls, Elliott nur bei HIGH/MODERATE', () => {
  const q = B.quantOf({ asOf: '2026-12-18', factors: { momentum: { score: 80, band: 'STRONG' }, value: { score: 10, band: 'VERY_WEAK' }, quality: { state: 'UNAVAILABLE' } },
    quantScore: { value: 75.8, place: 7, of: 399, bandLabel: 'Sehr stark' } });
  assert.deepEqual(q.score, { value: 76, place: 7, of: 399, band: 'Sehr stark' });
  assert.deepEqual(q.strong, ['Momentum']);
  assert.deepEqual(q.weak, ['Bewertung']);
  const noScore = B.quantOf({ factors: { risk: { score: 60, band: 'NEUTRAL' } }, quantScore: null, quantScoreText: 'Quant Score nicht verfügbar: belegt sind 47 % des Gewichts, nötig sind 60 %.' });
  assert.equal(noScore.score, null);
  assert.match(noScore.reason, /60 %/);
  assert.equal(B.quantOf(null), null);
  const up = Array.from({ length: 260 }, (_, i) => 100 + i), down = up.slice().reverse();
  assert.equal(B.trendOf(up).word, 'Aufwärtstrend intakt');
  assert.equal(B.trendOf(down).word, 'Abwärtstrend');
  assert.equal(B.trendOf(up.slice(0, 150)), null, 'unter 200 Tagen keine Aussage');
  const ti = { rows: [{ t: 'a', elliott: 'IMPULSE:3', elliottApplicable: 'MODERATE', direction: 'BULLISH', invalidation: 80 }, { t: 'b', elliott: 'WXY:Y', elliottApplicable: 'LOW' }], skipped: [{ t: 'c', text: 'Es fehlen 8 Wochenschlüsse.' }] };
  assert.equal(B.elliottOf(ti, 'a').countable, true);
  assert.match(B.elliottOf(ti, 'a').text, /Impuls, Welle 3, nach oben; ungültig unter 80,00 €/);
  assert.equal(B.elliottOf(ti, 'b').countable, false);
  assert.match(B.elliottOf(ti, 'c').text, /Wochenschlüsse/);
  assert.equal(B.elliottOf(ti, 'zz'), null);
  const s = B.moduleSentences({ name: 'SAP SE' }, { quant: q, technical: B.trendOf(up), elliott: null }).join(' ');
  assert.match(s, /Quant Score 76 von 100, Platz 7 von 399/);
  assert.match(s, /Technical: Aufwärtstrend intakt/);
  assert.match(s, /Elliott: keine Daten/);
});
