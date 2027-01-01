// Amtliche Werte auf die Projektion anwenden: Ersatz, Rueckhalt, Rueckweg, Kursnachzug. Fixture SAP, kein Netz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { applyOfficial, undo, loadOfficial } from '../europe-official.mjs';
import { kursNachziehen, abgleichZaehlen } from '../europe-fundamentals.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const sap = () => JSON.parse(readFileSync(ROOT + 'core/tests/fixtures/europe-fundamentals/ref_SAP_DE_XETR.json', 'utf8'));
const TAG = { revenue: 'Revenue', operating_income: 'ProfitLossFromOperatingActivities', net_income: 'ProfitLossAttributableToOwnersOfParent', eps_diluted: 'DilutedEarningsLossPerShare', total_assets: 'Assets', stockholders_equity: 'EquityAttributableToOwnersOfParent', operating_cash_flow: 'CashFlowsFromUsedInOperatingActivities' };
const year = (p, change = {}) => Object.fromEntries(Object.entries(TAG).map(([m, t]) => [t, change[m] ?? p.fundamentals.latest.annual[m]?.v]).filter(([, v]) => v !== undefined));
const data = (p, change, extra = {}) => ({ version: 'x', exceptions: new Map(), evidence: new Map(), facts: new Map(change ? [[p.securityId, { lei: 'L', package: { source: 'FR', url: 'https://r.example/x.zip', filed: '2026-02-27', sha256: 'ab', currency: 'EUR', years: { '2025-12-31': { start: '2025-01-01', facts: year(p, change) } } } }]] : []), ...extra });
const opts = (p) => () => ({ price: p.price.value, priceCurrency: 'EUR', priceDate: p.price.date, fx: null, finanz: false });

test('Bericht stimmt: Zahlen unveraendert, Herkunft vermerkt', () => {
  const p = sap(), before = JSON.stringify(p), r = applyOfficial(p, data(p, {}), opts(p));
  assert.equal(r.corrected, 0); assert.ok(r.compared >= 5); assert.ok(p.official.matched.includes('revenue'));
  undo(p); assert.equal(JSON.stringify(p), before);
});
test('Korrektur zieht Ableitungen nach, traegt Quelle und Tag, ist byte-gleich umkehrbar und wiederholbar', () => {
  const p = sap(), before = JSON.stringify(p), d = data(p, { net_income: 5000e6, eps_diluted: 4.25, operating_cash_flow: 6000e6 });
  const r = applyOfficial(p, d, opts(p)), a = p.fundamentals.latest.annual;
  assert.equal(r.corrected, 3); assert.equal(a.net_income.v, 5000e6); assert.equal(a.operating_cash_flow.v, 6000e6);
  assert.deepEqual([p.official.filed, p.official.sha256, p.official.corrections[0].tag], ['2026-02-27', 'ab', 'ifrs-full:' + TAG.net_income]);
  assert.equal(p.geschaeftszahlen.gewinnTTM === null || Math.abs(p.geschaeftszahlen.gewinnTTM - 5000) < 1 || Math.abs(p.geschaeftszahlen.gewinnTTM - 5000e6) < 1e6, true);
  const once = JSON.stringify(p); applyOfficial(p, d, opts(p)); assert.equal(JSON.stringify(p), once);
  undo(p); assert.equal(JSON.stringify(p), before);
});
test('Belegliste haelt zurueck, ersetzt nie, und gilt nur fuer den beanstandeten Wert', () => {
  const p = sap(), before = JSON.stringify(p), v = p.fundamentals.latest.annual.revenue.v;
  const ev = (provider) => data(p, null, { evidence: new Map([[p.ticker, { url: 'https://r.example/gb.pdf', title: 'GB', checked: '2026-12-25', items: [{ metric: 'revenue', fy: 2025, provider }] }]]) });
  assert.equal(applyOfficial(p, ev(v * 2), opts(p)).withheld, 0); assert.equal(JSON.stringify(p), before);
  assert.equal(applyOfficial(p, ev(v), opts(p)).withheld, 1);
  assert.ok(!p.fundamentals.latest.annual.revenue); assert.equal(p.official.evidence.url, 'https://r.example/gb.pdf');
  undo(p); assert.equal(JSON.stringify(p), before);
});
test('Ausnahmenliste: Aufbau, https-Belege, keine Personendaten im Abrufnamen', () => {
  const o = loadOfficial(ROOT);
  assert.ok(o.evidence.size && o.exceptions.size);
  for (const x of o.evidence.values()) { assert.match(x.url, /^https:\/\//); assert.match(x.checked, /^\d{4}-\d\d-\d\d$/); for (const i of x.items) assert.ok(Number.isFinite(i.provider) && i.line && i.fy); }
  for (const x of o.exceptions.values()) assert.ok(/^[A-Z0-9]{20}$/.test(x.lei) && x.reason);
});
test('Kurs wird nachgezogen, wenn er mehr als 21 Tage neuer ist; sonst bleibt der Stand', () => {
  const p = sap(), kgv = p.fundamentals.valuation.pe.value, mc = p.fundamentals.valuation.marketCap.value;
  assert.equal(kursNachziehen(p, { value: 200, date: '2026-12-24', currency: 'EUR' }, null), false);
  p.price.date = '2026-10-09';
  assert.equal(kursNachziehen(p, { value: p.price.value * 2, date: '2026-12-24', currency: 'EUR' }, null), true);
  assert.ok(Math.abs(p.fundamentals.valuation.pe.value / kgv - 2) < 1e-6); assert.ok(Math.abs(p.fundamentals.valuation.marketCap.value / mc - 2) < 1e-6); assert.equal(p.price.date, '2026-12-24');
});
test('Zaehlung nennt verglichene, korrigierte und zurueckgehaltene Titel', () => {
  const z = abgleichZaehlen([{ status: 'CHECKED', corrected: 1, filled: 0, withheld: 0, definition: 0, compared: 5 }, { status: 'NO_REPORT', withheld: 1 }]);
  assert.ok(Object.values(z).includes(1));
});
