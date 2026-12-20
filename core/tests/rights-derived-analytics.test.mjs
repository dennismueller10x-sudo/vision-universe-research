/** Rechte (Owner 20.12.2026): Marketstack- und Fiscal-Daten auch fuer abgeleitete Analysen in der eigenen App.
 *  Die Fiscal-Verbote bleiben, die Marketstack-Registry bleibt byte-gleich an das veroeffentlichte Manifest gebunden. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const PRODUCTS = ['Quant', 'Technical', 'Elliott', 'Supertrader', 'Screener', 'Watchlist', 'Mein-Dashboard', 'Split- und Dividendenbereinigung'];

test('Owner-Entscheidung mit Datum und Wortlaut, beide Anbieter, alle Produkte', () => {
  const r = read('core/rights/derived-analytics.json');
  assert.equal(r.schema, 'vu-derived-analytics-rights-1');
  assert.equal(r.status, 'CONFIRMED_BY_OWNER');
  assert.equal(r.permitted, true);
  assert.equal(r.ownerDecision.date, '2026-12-20');
  assert.match(r.ownerDecision.quote, /Quant-Technik, Elliott Supertrader und Co\. verwenden/);
  assert.deepEqual(r.products, PRODUCTS);
  assert.deepEqual(r.providers.map((p) => p.provider), ['MARKETSTACK', 'FISCAL_AI']);
  for (const p of r.providers) assert.ok(read(p.rightsRef), p.rightsRef);
});

test('Fiscal: Lizenzverbote bleiben, Ableitung erlaubt', () => {
  const f = read('core/rights/fiscal-display.json');
  assert.equal(f.rawRedistribution, false);
  assert.equal(f.permittedUse, 'NORMALIZED_PRODUCT_DISPLAY');
  assert.match(f.licence, /Prohibited: making the raw data available as a dataset, systematic caching or storage beyond operating the application, use for AI\/ML training/);
  for (const x of ['Provider RAW responses', 'bulk dataset redistribution', 'AI training', 'Actions artifacts with provider values']) assert.ok(f.excluded.includes(x), x);
  assert.equal(f.derivedAnalytics.permitted, true);
  assert.deepEqual(f.derivedAnalytics.products, PRODUCTS);
  assert.equal(f.derivedAnalytics.registry, 'core/rights/derived-analytics.json');
  assert.ok(f.ownerDecisions.some((d) => d.date === '2026-12-20'));
});

test('Marketstack-Registry bleibt an das veroeffentlichte Europa-Manifest gebunden (sonst faellt Europa aus)', () => {
  const bytes = readFileSync(new URL('core/rights/marketstack-display.json', root));
  const m = read('discover/data/europe/manifest.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), m.rightsEvidence.sha256);
  const r = JSON.parse(bytes);
  assert.equal(r.rawRedistribution, false);
});
