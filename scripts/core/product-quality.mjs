/* PQ-Regeln (core/product-quality.js): liest die veroeffentlichten Produktartefakte und meldet ihren Zustand.
   Kein Anbieterzugriff, schreibt nichts. Eingebunden in scripts/core/data-quality.mjs. */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { require, REPO_ROOT } from './lib.mjs';
import { resolveProductUniverse } from '../market/universe-source.mjs';
import { loadDuplicateResolution, DEFAULT_DUPLICATE_RESOLUTION_FILE } from '../market/lib/security-master-duplicate-resolution.mjs';
const PQ = require(join(REPO_ROOT, 'core/product-quality.js'));

/* series: die schon geladenen Tagesreihen aus quant/data/market/discover-series (data-quality.mjs liest sie ohnehin);
   ohne Angabe liest diese Funktion sie selbst. */
export function productRules({ root = REPO_ROOT, now = new Date(), series = null } = {}) {
  const p = rel => join(root, rel);
  const maybe = rel => { try { return existsSync(p(rel)) ? JSON.parse(readFileSync(p(rel), 'utf8')) : null; } catch { return null; } };
  const maybeGz = rel => { try { return existsSync(p(rel)) ? JSON.parse(gunzipSync(readFileSync(p(rel))).toString('utf8')) : null; } catch { return null; } };
  const rules = [];
  let product = null; try { product = resolveProductUniverse(root).securities; } catch { /* Quelle fehlt: Liste entfaellt */ }
  const productCount = product ? product.length : undefined; // Bezug der relativen Deckung (PQ-1, PQ-11); ohne Quelle entfaellt nur der Vergleich
  rules.push(PQ.universeList(maybeGz('quant/data/product/universe-list-v1.json.gz'), now.toISOString().slice(0, 10),
    require(join(REPO_ROOT, 'quant/engines/factor-evidence.js')).FACTOR_REASONS, productCount));
  rules.push(PQ.marketStatus(maybe('quant/data/market/status.json'), require(join(REPO_ROOT, 'quant/engines/data-mode.js')).MODES));
  const decisions = (maybe('quant/data/market/security-master/eligibility.json') || {}).decisions;
  rules.push(PQ.benchmarkNotInUniverse({
    Produktuniversum: product,
    'Gate-Universum': (maybe('quant/data/market/scale/universe-FULL_UNIVERSE.json') || {}).securities,
    Marktfaehigkeit: (maybe('quant/data/universe/market-capability.json') || {}).members,
    'Security Master': Array.isArray(decisions) ? decisions : decisions ? Object.values(decisions) : null,
    'Titelreihen der Studien': existsSync(p('quant/data/market/discover-series-long/ref_SPY.json')) ? [{ securityId: 'ref_SPY' }] : []
  }));
  rules.push(PQ.observationSummary(maybe('quant/data/product/setup-observations-v1/summary.json')));
  rules.push(PQ.secUniverse(maybe('quant/data/universe/sec-universe.json')));
  const V3 = 'quant/data/technical-intelligence/v3';
  rules.push(PQ.technicalV3({ index: maybeGz(V3 + '/index.json.gz'), meta: maybe(V3 + '/meta.json'),
    shard: (maybeGz(V3 + '/shards/AA.json.gz') || {}).instruments }, require(join(REPO_ROOT, 'quant/engines/technical/elliott/elliott-v3.js')).ENGINE_VERSION));
  let dup = null; try { dup = loadDuplicateResolution(DEFAULT_DUPLICATE_RESOLUTION_FILE).doc.records; } catch { /* Register unlesbar: prueft der Code-Test */ }
  rules.push(PQ.duplicateResolutionSeries(dup, rel => existsSync(p(rel))));
  const search = maybe('discover/data/search/GLOBAL.json'), calendar = maybe('discover/data/europe/calendar.json'), manifest = maybe('discover/data/europe/manifest.json');
  if (search && calendar && manifest) {
    const Universe = require(join(REPO_ROOT, 'core/discover-universe.js'));
    const asOf = search.entries.filter(d => d.region === 'EUROPE').map(d => d.asOf).sort().at(-1);
    /* Stand der Europa-Daten als "jetzt": nur bewerten, was die Freigabe zulaesst */
    const authority = { allowed: true, catalogSha256: manifest.catalog.sha256, calendar }, at = asOf + 'T20:00:00Z';
    rules.push(PQ.requiredSearchTitles(search, (index, query) => Universe.search(index, query, { authority, now: at, limit: 5 }),
      [['NVIDIA', 'US'], ['Palantir', 'US'], ['Rheinmetall', 'EUROPE'], ['Allianz', 'EUROPE'], ['SAP', 'EUROPE'], ['2G Energy', 'EUROPE']]));
  } else rules.push(PQ.requiredSearchTitles(null));
  rules.push(PQ.totalReturnMeasurement(maybe('quant/data/providers/total-return-verification.json')));
  rules.push(PQ.factorCoverage(maybe('quant/data/market/factors/factors-FULL_UNIVERSE.json')));
  rules.push(PQ.secMetricCoverage(maybe('quant/data/sec/consumer_coverage.json')));
  rules.push(PQ.serviceCoverage(maybe('quant/data/universe/market-capability.json'), maybe('quant/data/product/technical-signals-v1/summary.json'),
    maybeGz('quant/data/product/technical-signals-v1/signals-20.json.gz'), productCount));
  /* DQ-PQ-12/13 (aus quant/tests/market-calendar): Kalender gegen den Live-Stand der Referenz- und Tagesreihen */
  const marketCalendar = maybe('quant/config/market-calendar.json');
  const PREVIEW = 'quant/data/market/golden-preview/daily';
  const ls = (rel, re) => existsSync(p(rel)) ? readdirSync(p(rel)).filter(n => re.test(n)).sort() : [];
  rules.push(PQ.calendarReferenceSeries(ls(PREVIEW, /^ref_.*\.json$/).map(f => {
    const doc = maybe(PREVIEW + '/' + f);
    return doc && Array.isArray(doc.bars) ? { name: f.replace(/^ref_|\.json$/g, ''), dates: doc.bars.map(b => b.date) } : null;
  }).filter(Boolean), marketCalendar));
  const daily = series || ls('quant/data/market/discover-series', /^ref_.*\.json$/).map(f => maybe('quant/data/market/discover-series/' + f)).filter(Boolean);
  rules.push(PQ.calendarWindowCoverage(daily.filter(d => Array.isArray(d.points) && d.points.length)
    .map(d => ({ id: d.securityId || d.ticker || '?', from: d.points.slice(-270)[0][0] })), marketCalendar));
  /* DQ-PQ-14 (aus quant/tests/factor-evidence): Breite der Faktor-Evidenz */
  rules.push(PQ.factorEvidenceBreadth(factorEvidenceAggregate(root)));
  return rules;
}

function factorEvidenceAggregate(root) {
  const FE = require(join(REPO_ROOT, 'quant/engines/factor-evidence.js'));
  const dir = join(root, 'quant/data/product/factor-evidence-v1'), hist = join(root, 'quant/data/product/factor-evidence-history');
  if (!existsSync(join(dir, 'summary.json'))) return null;
  let summary; try { summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')); } catch { return null; }
  const current = summary.methodologyVersion === FE.METHODOLOGY_VERSION && summary.derivedFrom === FE.DERIVED_FROM;
  const shards = readdirSync(dir).filter(n => n.endsWith('.json.gz') && n !== 'screening.json.gz' && n !== 'summary.json.gz');
  const agg = { current, shards: shards.length, published: summary.counts && summary.counts.published, checked: 0, available: 0, withReason: 0, withMarketCap: 0,
    multiListingGroups: 0, singleWithMarketCap: 0, snapshots: [] };
  if (!current) return agg;
  const proCik = new Map();
  for (const name of shards) {
    let shard; try { shard = JSON.parse(gunzipSync(readFileSync(join(dir, name))).toString('utf8')); } catch { continue; }
    for (const row of Object.values(shard.securities || {})) {
      agg.checked++;
      for (const id of FE.FACTOR_ORDER) if (row.factors && row.factors[id] && row.factors[id].state === 'AVAILABLE') agg.available++;
      if (row.marketCapReason === 'SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING') agg.withReason++;
      if (Number.isFinite(row.marketCap)) agg.withMarketCap++;
      if (row.cik) { const k = String(row.cik); if (!proCik.has(k)) proCik.set(k, []); proCik.get(k).push(Number.isFinite(row.marketCap)); }
    }
  }
  for (const caps of proCik.values()) { if (caps.length > 1) agg.multiListingGroups++; else if (caps[0]) agg.singleWithMarketCap++; }
  try {
    const index = JSON.parse(readFileSync(join(hist, 'index.json'), 'utf8'));
    for (const date of index.series[FE.METHODOLOGY_VERSION] || []) {
      try { agg.snapshots.push({ asOf: date, rows: Object.keys(JSON.parse(gunzipSync(readFileSync(join(hist, FE.METHODOLOGY_VERSION, date + '.json.gz'))).toString('utf8')).rows).length }); }
      catch { agg.snapshots.push({ asOf: date, rows: 0 }); }
    }
  } catch { /* Historie fehlt: der Test verlangt sie, hier nur die Breite */ }
  return agg;
}
