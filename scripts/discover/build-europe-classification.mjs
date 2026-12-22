#!/usr/bin/env node
// Sektor und Branche der europaeischen Titel in derselben Taxonomie wie die US-Aktien (21.12.2026).
//
// Quelle (gepflegt): discover/config/europe-classification.json, securityId -> SEC-SIC vierstellig mit Begruendung.
// Ableitung genau wie bei den US-Aktien: Sektor = products/screener/producer/sic.mjs#sectorFromSic (Zahlungsabwickler wie
// PAYMENTS_FIN: Finanzen), Branche = SIC-Hauptgruppe (MAJOR_GROUPS), SIC-Division fuer die Vergleichsgruppen wie
// quant/data/product/sic-peer-taxonomy-v1.json (sic4_industry -> sic_division).
// Artefakt: discover/data/europe/classification.json (securityId -> sector, sectorLabel, industry, sic4, sic2, sicDivision, ...).
// Deterministisch aus der Quelle (kein Zeitstempel, kein Anbieterabruf). Abdeckung des Katalogs: --check bzw. coverage().
// Aufruf: node scripts/discover/build-europe-classification.mjs [--root=.] [--out=discover/data/europe/classification.json] [--check]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAJOR_GROUPS, SECTORS, SIC_SECTOR_VERSION, sectorFromSic } from '../../products/screener/producer/sic.mjs';

export const SCHEMA = 'vu-europe-classification-1';
export const SOURCE = 'discover/config/europe-classification.json';
export const ARTIFACT = 'discover/data/europe/classification.json';
const SEC_CODES = 'quant/data/sec/sic-history/sic-codes.json';
const US_TAXONOMY = 'quant/data/product/sic-peer-taxonomy-v1.json';
const CATALOG = 'discover/data/europe/catalog.json';

/** SIC-Division (A-J) wie die SEC bzw. sic-peer-taxonomy-v1.json#divisions. */
export function sicDivision(sic4) {
  const c = Number(sic4);
  if (!Number.isInteger(c) || c <= 0) return null;
  if (c < 1000) return 'A';
  if (c < 1500) return 'B';
  if (c < 1800) return 'C';
  if (c < 4000) return 'D';
  if (c < 5000) return 'E';
  if (c < 5200) return 'F';
  if (c < 6000) return 'G';
  if (c < 6800) return 'H';
  if (c < 9100) return 'I';
  return 'J';
}

/** Eine Zeile des Artefakts aus einem Quelleintrag (wirft bei ungueltigem Code). */
export function classify(entry, allowed) {
  const sic4 = String(entry.sic4 || '');
  if (!/^\d{4}$/.test(sic4)) throw new Error('SIC4_INVALID:' + entry.ticker);
  if (allowed && !allowed.has(sic4)) throw new Error('SIC4_NOT_IN_TAXONOMY:' + entry.ticker + ':' + sic4);
  if (entry.basis !== 'SEC' && entry.basis !== 'ACTIVITY') throw new Error('BASIS_INVALID:' + entry.ticker);
  if (entry.basis === 'SEC' && !entry.secTicker) throw new Error('SEC_TICKER_MISSING:' + entry.ticker);
  if (!entry.note || !String(entry.note).trim()) throw new Error('NOTE_MISSING:' + entry.ticker);
  const sector = entry.payments === true ? 'fin' : sectorFromSic(sic4);
  const sic2 = sic4.slice(0, 2);
  const industry = sic2 !== '99' ? (MAJOR_GROUPS[sic2] || null) : null;
  if (!sector || !industry) throw new Error('CLASSIFICATION_INCOMPLETE:' + entry.ticker);
  return {
    ticker: entry.ticker, sic4, sic2, sicDivision: sicDivision(sic4), sector, sectorLabel: SECTORS[sector], industry,
    classificationSource: entry.basis === 'SEC' ? 'SEC_SIC' : 'VU_SIC_ASSIGNED',
    ...(entry.secTicker ? { secTicker: entry.secTicker } : {}),
    ...(entry.largestSegmentRule ? { largestSegmentRule: true } : {}),
    ...(entry.payments ? { payments: true } : {}),
    note: entry.note
  };
}

export function build({ root = process.cwd() } = {}) {
  const src = JSON.parse(readFileSync(join(root, SOURCE), 'utf8'));
  if (src.schema !== 'vu-europe-classification-source-1') throw new Error('SOURCE_SCHEMA_INVALID');
  const allowed = new Set(Object.keys(JSON.parse(readFileSync(join(root, SEC_CODES), 'utf8')).codes || {}));
  if (existsSync(join(root, US_TAXONOMY))) for (const k of Object.keys(JSON.parse(readFileSync(join(root, US_TAXONOMY), 'utf8')).industryIssuerCounts || {})) allowed.add(k);
  const securities = {};
  for (const id of Object.keys(src.entries).sort()) securities[id] = classify(src.entries[id], allowed);
  const bySector = {};
  for (const c of Object.values(securities)) bySector[c.sector] = (bySector[c.sector] || 0) + 1;
  return {
    schema: SCHEMA, asOf: src.asOf, sectorVersion: SIC_SECTOR_VERSION, source: SOURCE,
    taxonomy: 'SEC-SIC vierstellig wie die US-Aktien; Sektor products/screener/producer/sic.mjs#sectorFromSic (Zahlungsabwickler: Finanzen), Branche = SIC-Hauptgruppe (MAJOR_GROUPS), Division wie quant/data/product/sic-peer-taxonomy-v1.json',
    sectors: SECTORS,
    counts: { entries: Object.keys(securities).length, bySector: Object.fromEntries(Object.entries(bySector).sort()) },
    securities
  };
}

/** Abdeckung des Europa-Katalogs (nicht im Artefakt, damit es nicht von Datenlaeufen abhaengt): fehlende Titel, abweichende Kuerzel. */
export function coverage({ root = process.cwd(), data = null } = {}) {
  const d = data || build({ root });
  const catalog = existsSync(join(root, CATALOG)) ? JSON.parse(readFileSync(join(root, CATALOG), 'utf8')) : { securities: [] };
  const list = catalog.securities || [];
  const missing = list.filter((s) => !d.securities[s.securityId]).map((s) => s.securityId).sort();
  const tickerMismatch = list.filter((s) => d.securities[s.securityId] && d.securities[s.securityId].ticker !== s.ticker).map((s) => s.securityId).sort();
  return { catalog: list.length, covered: list.length - missing.length, missing, tickerMismatch };
}

export function write({ root = process.cwd(), out } = {}) {
  const data = build({ root });
  const target = resolve(root, out || ARTIFACT);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(data) + '\n');
  return data;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const root = arg('root') || process.cwd();
  if (process.argv.includes('--check')) {
    const want = JSON.stringify(build({ root })) + '\n';
    const have = existsSync(join(root, ARTIFACT)) ? readFileSync(join(root, ARTIFACT), 'utf8') : '';
    if (want !== have) { console.error('veraltet: ' + ARTIFACT + ' (node scripts/discover/build-europe-classification.mjs)'); process.exit(1); }
    const cov = coverage({ root });
    if (cov.missing.length || cov.tickerMismatch.length) { console.error('Luecken im Europa-Katalog: ' + JSON.stringify(cov)); process.exit(1); }
    console.log('aktuell: ' + ARTIFACT + ' (' + cov.covered + ' von ' + cov.catalog + ' Titeln)');
  } else {
    const d = write({ root, out: arg('out') });
    const cov = coverage({ root, data: d });
    console.log(JSON.stringify({ entries: d.counts.entries, covered: cov.covered, catalog: cov.catalog, missing: cov.missing, tickerMismatch: cov.tickerMismatch, bySector: d.counts.bySector }));
  }
}
