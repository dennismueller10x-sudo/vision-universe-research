#!/usr/bin/env node
// Europa-Universum des Screeners (Strang M, 08.11.2026): einfache Kursspalten aus den
// veröffentlichten Europa-Schlusskursen (discover/data/europe). Gebaut bei der Veröffentlichung
// wie universe-US_REAL.json (scripts/vu2/build-release.mjs); nichts davon wird committet.
// Rechenregel und Schwellen: screener/europe-close-metrics.js. Kein Anbieterabruf, kein Fachmodell.
// Aufruf: node products/screener/producer/build-europe.mjs [--root=.] [--out=screener/data]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const Calendar = require('../../../core/europe-exchange-calendar.js');
const Metrics = require('../../../screener/europe-close-metrics.js');
const Fx = require('../../../quant/engines/fx/index.js');
const Adjust = require('../../../core/europe-price-adjustment.js');

export const SCHEMA = 'vu-screener-europe-1';
const FIELDS = ['price', 'r1m', 'r3m', 'r6m', 'r1y', 'fromHigh52w', 'vsSma50', 'coverage1y'];
/* DAX-Vergleich wie die Aktienseite (core/europe-stock-brief.js#daxComparison mit europe-detail.js#benchmarkComparison). */
const Detail = require('../../../discover/engines/europe-detail.js');
const Brief = require('../../../core/europe-stock-brief.js');

async function json(path) { return JSON.parse(await readFile(path, 'utf8')); }
/* Europa in Euro (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen“): Kurs und Kursspalten
   der Nicht-Euro-Aktien (CHF, DKK, SEK, GBX …) aus der in Euro umgerechneten Reihe, Punkt für Punkt mit dem EZB-Referenzkurs
   des Tages über den zentralen FX-Layer (quant/engines/fx). Fehlt ein Kurs, bleibt die Zeile in der Börsenwährung.

   Quelle der Kurse wie bei der Aktienseite: quant/data/market/fx/ecb/ in der ausgelieferten Fassung. Die Datenart
   fxReference steht im Datenzweig (core/registry/data-branch.json, BRANCH_ONLY); Pages legt den Zweig über main
   (scripts/ci/overlay-data-branch.mjs), Läufe säen ihn mit scripts/ci/seed-data-branch.sh. Die Kopie in main ist
   eingefroren. Liegt der Zweig als Ref vor (DATA_BRANCH_REF, von fetchDataBranch geholt), gilt je Datei dieselbe
   Regel wie beim Ausliefern: die Fassung des Zweigs, wenn sie gültig und nicht älter ist; sonst der Arbeitsbaum. */
export const DATA_BRANCH_REF = 'refs/remotes/origin/data/live';
export const FX_DIR = 'quant/data/market/fx/ecb';

/** Holt den Datenzweig flach als DATA_BRANCH_REF (nur Baum, Dateien bei Bedarf). Für Werkzeuge außerhalb der Läufe. */
export function fetchDataBranch(root) {
  try {
    const branch = JSON.parse(readFileSync(join(root, 'core/registry/data-branch.json'), 'utf8')).branch;
    execFileSync('git', ['fetch', '--quiet', '--depth=1', '--filter=blob:none', 'origin', `refs/heads/${branch}:${DATA_BRANCH_REF}`], { cwd: root, stdio: 'ignore', timeout: 60000 });
    return true;
  } catch { return false; }
}
function branchFile(root, ref, path) {
  try { return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}
function hasRef(root, ref) {
  try { execFileSync('git', ['rev-parse', '--verify', '-q', ref + '^{commit}'], { cwd: root, stdio: 'ignore' }); return true; } catch { return false; }
}
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
const stand = (d) => (d && (d.last || d.asOf || (Array.isArray(d.points) && d.points.length ? d.points.at(-1)[0] : null))) || '';

/** FX-Layer über die EZB-Reihen; layer.fxStand nennt Quelle und Stand. ref: false = nur Arbeitsbaum. */
export function fxLayer(root, { ref = DATA_BRANCH_REF } = {}) {
  const useRef = ref && hasRef(root, ref);
  const read = (name) => {
    const local = parse((() => { try { return readFileSync(join(root, FX_DIR, name), 'utf8'); } catch { return null; } })());
    const branch = useRef ? parse(branchFile(root, ref, `${FX_DIR}/${name}`)) : null;
    return branch && stand(branch) >= stand(local) ? { doc: branch, from: 'data/live' } : { doc: local, from: 'main' };
  };
  const idx = read('index.json'), index = idx.doc;
  if (!index) return null;
  const store = Fx.Rates.createStore();
  let last = '', from = idx.from;
  for (const pair of index.pairs || []) {
    if (pair.base !== 'EUR' || !pair.file) continue;
    const { doc: d, from: f } = read(pair.file);
    if (d && Array.isArray(d.points) && d.points.length) {
      store.ingest('EUR', pair.quote, d.points, Fx.Providers.ingestMeta(d.source || 'ecb', { frequency: d.frequency || 'DAILY' }));
      if (d.points.at(-1)[0] > last) last = d.points.at(-1)[0];
      if (f !== from) from = 'gemischt';
    } /* Paar ohne lesbare Reihe: Aktien dieser Währung bleiben in der Börsenwährung */
  }
  const layer = Fx.Contract.createLayer({ store, storage: null });
  layer.fxStand = { quelle: from, asOf: last || null };
  return layer;
}
function shift(date, days) { return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10); }

/* Die Reihe, auf der die Aktienseite den DAX-Vergleich rechnet (discover/engines/europe-product.js#detail): die 1-Jahres-Reihe
   (series/<id>.json, client.getPriceSeries range 1Y), in Euro über denselben FX-Layer (ohne Kurs wie die Seite in der Börsenwährung).
   Gleiche Reihe = gleiche Stichtage = eine Zahl. */
function priceAdjustment() { try { return require('../../../core/europe-price-adjustment.js'); } catch { return null; } }
async function pagePoints(path, currency, fx) {
  if (!existsSync(path)) return null;
  const series = await json(path);
  let points = series.points || [];
  /* Splits wie core/europe-market-data.js (Reihe der Seite): core/europe-price-adjustment.js, sobald vorhanden. */
  const Adjust = priceAdjustment();
  if (Adjust && (series.basis || 'RAW_UNADJUSTED') === 'RAW_UNADJUSTED') { const a = Adjust.adjust(points, null, series.corporateActions); if (a && a.splits) points = a.points; }
  if (currency !== 'EUR') {
    const eur = fx ? fx.regionSeries(points, currency, 'EUROPE') : null;
    if (eur && eur.available && eur.points.length === points.length) points = eur.points; /* sonst wie die Seite: Börsenwährung */
  }
  return points;
}

export async function buildEurope({ root = process.cwd(), fx: fxIn } = {}) {
  const base = join(root, 'discover/data/europe');
  const manifest = await json(join(base, 'manifest.json'));
  const catalog = await json(join(base, 'catalog.json'));
  if (manifest.publicationAllowed !== true || catalog.publicationAllowed !== true) throw Error('EUROPE_PUBLICATION_NOT_ALLOWED');
  const blocked = new Set((manifest.publication?.blocked || []).map((b) => b.securityId));
  const rows = [], reasons = {}, fx = fxIn === undefined ? fxLayer(root) : fxIn;
  /* DAX-Vergleich wie die Aktienseite (core/europe-stock-brief.js#daxComparison); ohne dax.json kein Feld dax. */
  const daxPath = join(base, 'benchmark', 'dax.json');
  const dax = existsSync(daxPath) ? await json(daxPath) : null;
  let withDax = 0;
  let converted = 0, nativeKept = 0;
  for (const s of catalog.securities) {
    if (blocked.has(s.securityId)) continue;
    const l = s.listings[0];
    const long = join(base, 'series-long', s.securityId + '.json'), short = join(base, 'series', s.securityId + '.json');
    const path = existsSync(long) ? long : existsSync(short) ? short : null;
    if (!path) continue;
    const series = await json(path);
    if (series.securityId !== s.securityId || series.currency !== l.currency || (series.quoteUnit && series.quoteUnit !== l.currency)) continue;
    // Splits aus den abgeleiteten Kapitalmassnahmen (core/europe-price-adjustment.js, Faktoren nur ueber return-series.js#splitFactors).
    let points = Adjust.adjust(series.points || [], null, series.corporateActions).points, currency = l.currency, originalCurrency = null;
    if (currency !== 'EUR') {
      const eur = fx ? fx.regionSeries(points, currency, 'EUROPE') : null;
      if (eur && eur.available && eur.points.length === points.length) { points = eur.points; originalCurrency = eur.quoteUnit || currency; currency = eur.displayCurrency; converted++; }
      else nativeKept++;
    }
    const last = points.length ? points[points.length - 1][0] : null;
    if (!last) continue;
    const expected = Calendar.sessions(l.mic, shift(last, -420), last).map((x) => x.date);
    const m = Metrics.compute(points, expected);
    if (m.values.price === null) continue;
    Object.values(m.reasons).forEach((r) => { reasons[r] = (reasons[r] || 0) + 1; });
    const ia = l.identityAdmission || {};
    const cmp = dax ? Brief.daxComparison(await pagePoints(short, l.currency, fx), dax, Detail) : null;
    if (cmp) withDax++;
    rows.push({
      securityId: s.securityId, name: s.name, ticker: s.ticker, isin: s.isin,
      country: ia.issuerCountry || l.country || null, mic: l.mic, currency, ...(originalCurrency ? { originalCurrency } : {}), asOf: last,
      indexes: (s.indexes || []).map((x) => x.index),
      logoKey: s.logo && s.logo.status === 'LOGO_VALID' ? s.logo.key : null,
      href: '/discover/#/s/EUROPE/' + encodeURIComponent(s.securityId),
      ...Object.fromEntries(FIELDS.map((f) => [f, m.values[f] ?? null])),
      ...(cmp ? { dax: cmp } : {}),
    });
  }
  const asOf = rows.map((r) => r.asOf).sort().at(-1) || null;
  const filled = Object.fromEntries(FIELDS.map((f) => [f, rows.filter((r) => r[f] !== null).length]));
  return {
    schema: SCHEMA, universeId: 'EUROPE', universeLabel: 'Europäische Aktien', asOf, count: rows.length,
    blocked: blocked.size, basis: 'RAW_UNADJUSTED', rule: Metrics.RULE, metricsVersion: Metrics.VERSION,
    catalogSha256: manifest.catalog?.sha256 || null, coverage: filled, emptyReasons: reasons,
    currency: { display: 'EUR', convertedFromOther: converted, keptInListingCurrency: nativeKept, fxSource: 'EZB-Referenzkurse je Tag (quant/data/market/fx/ecb)', ...(fx && fx.fxStand ? { fxAsOf: fx.fxStand.asOf } : {}) },
    ...(dax ? { benchmark: { id: 'DAX', proxy: Brief.DAX_PROXY, asOf: dax.to || null, rows: withDax } } : {}), rows,
  };
}

export async function writeEurope({ root = process.cwd(), out, log = console.log } = {}) {
  const data = await buildEurope({ root });
  const target = resolve(out || join(root, 'screener/data'));
  await mkdir(target, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(data));
  await writeFile(join(target, 'universe-EUROPE.json'), bytes);
  log(`geschrieben: ${join(target, 'universe-EUROPE.json')} (${data.count} Aktien, ${(bytes.length / 1024).toFixed(0)} KiB)`);
  return { count: data.count, bytes: bytes.length, asOf: data.asOf, coverage: data.coverage };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const r = await writeEurope({ root: arg('root') || process.cwd(), out: arg('out') });
  console.log(JSON.stringify(r));
}
