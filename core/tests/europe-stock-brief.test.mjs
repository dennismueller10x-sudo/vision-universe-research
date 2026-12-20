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

test('Kurzform: Euro, Geschäftszahlen aus Fiscal.ai, Sätze ohne Empfehlung; fehlende Zahlen heißen „keine Daten“', () => {
  const b = B.brief(rows[1], doc, rows);
  assert.equal(b.inEuro, true);
  assert.equal(b.fundamentals.revenueTTM, 39387e6);
  assert.equal(b.fundamentals.pe, 26.59);
  assert.equal(b.fundamentals.source, 'Fiscal.ai');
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
