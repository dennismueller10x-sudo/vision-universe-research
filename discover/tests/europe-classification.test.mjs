// Sektor und Branche der Europa-Titel in der US-Taxonomie (scripts/discover/build-europe-classification.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build, classify, coverage, sicDivision, ARTIFACT } from '../../scripts/discover/build-europe-classification.mjs';
import { sectorForIssuer, MAJOR_GROUPS, SECTORS } from '../../products/screener/producer/sic.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const built = build({ root });

test('Artefakt ist mit dem Erzeuger reproduzierbar (Quelle -> classification.json)', () => {
  assert.equal(readFileSync(join(root, ARTIFACT), 'utf8'), JSON.stringify(built) + '\n');
});

test('jede Zuordnung ist vollstaendig und folgt der Ableitung', () => {
  const cov = coverage({ root, data: built });
  assert.deepEqual(cov.tickerMismatch, []);
  if (cov.missing.length) console.log('# Europa-Titel ohne Zuordnung (Quelle ergaenzen): ' + cov.missing.join(', '));
  for (const c of Object.values(built.securities)) {
    assert.ok(SECTORS[c.sector], c.ticker);
    assert.equal(c.sectorLabel, SECTORS[c.sector]);
    assert.equal(c.industry, MAJOR_GROUPS[c.sic2]);
    assert.equal(c.sicDivision, sicDivision(c.sic4));
    assert.ok(c.note && c.note.length >= 3, c.ticker);
  }
});

test('dieselbe Ableitung wie die US-Aktien (sectorForIssuer, SEC-Code der US-Notierung)', () => {
  const tax = JSON.parse(readFileSync(join(root, 'quant/data/product/sic-peer-taxonomy-v1.json'), 'utf8'));
  const usSic = new Map(tax.rows.map((r) => [r[0], r[5]]));
  for (const c of Object.values(built.securities)) {
    if (!c.payments) assert.equal(c.sector, sectorForIssuer(c.sic4, null), c.ticker);
    if (c.secTicker && usSic.has(c.secTicker)) assert.equal(c.sic4, usSic.get(c.secTicker), c.ticker + ' vs ' + c.secTicker);
  }
  const s = built.securities;
  assert.deepEqual([s.ref_SAP_DE_XETR.sectorLabel, s.ref_SAP_DE_XETR.industry], ['Technologie', 'Unternehmensdienste und Software']);
  assert.deepEqual([s.ref_ALV_DE_XETR.sectorLabel, s.ref_ALV_DE_XETR.industry], ['Finanzen', 'Versicherungen']);
  assert.deepEqual([s.ref_VOW3_DE_XETR.sectorLabel, s.ref_VOW3_DE_XETR.industry], ['Zyklischer Konsum', 'Fahrzeuge und Luftfahrt']);
  assert.equal(s.ref_ADYEN_AS_XAMS.sector, 'fin', 'Zahlungsabwickler wie PAYMENTS_FIN');
});

test('ungueltige Quelleintraege werden abgelehnt', () => {
  const ok = { ticker: 'X', sic4: '7372', basis: 'ACTIVITY', note: 'Software' };
  assert.equal(classify(ok, new Set(['7372'])).sectorLabel, 'Technologie');
  assert.throws(() => classify({ ...ok, sic4: '737' }), /SIC4_INVALID/);
  assert.throws(() => classify({ ...ok, sic4: '7375' }, new Set(['7372'])), /SIC4_NOT_IN_TAXONOMY/);
  assert.throws(() => classify({ ...ok, basis: 'SEC' }, new Set(['7372'])), /SEC_TICKER_MISSING/);
  assert.throws(() => classify({ ...ok, note: '' }, new Set(['7372'])), /NOTE_MISSING/);
});

test('Aktienseite: applyClassification setzt Sektor · Branche, ohne vorhandene Angaben zu ueberschreiben', () => {
  const E = require('../engines/europe-detail.js');
  const out = E.applyClassification({ securityId: 'ref_SAP_DE_XETR', symbol: 'SAP.DE' }, built);
  assert.equal(out.sectorLabel, 'Technologie');
  assert.equal(out.industry, 'Unternehmensdienste und Software');
  assert.equal(out.sic4, '7372');
  assert.equal(out.sector, undefined, 'kuratierter Sektor bleibt leer wie bei US-Aktien ohne Kuratierung');
  const kept = E.applyClassification({ securityId: 'ref_SAP_DE_XETR', industry: 'Eigene' }, built);
  assert.equal(kept.industry, 'Eigene');
  const none = { securityId: 'ref_UNBEKANNT_XETR' };
  assert.equal(E.applyClassification(none, built), none);
  assert.equal(E.applyClassification(none, null), none);
});
