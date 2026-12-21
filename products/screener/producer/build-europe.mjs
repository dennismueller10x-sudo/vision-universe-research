#!/usr/bin/env node
// Europa-Universum des Screeners (Strang M, 08.11.2026): einfache Kursspalten aus den
// veröffentlichten Europa-Schlusskursen (discover/data/europe). Gebaut bei der Veröffentlichung
// wie universe-US_REAL.json (scripts/vu2/build-release.mjs); nichts davon wird committet.
// Rechenregel und Schwellen: screener/europe-close-metrics.js. Kein Anbieterabruf, kein Fachmodell.
// Aufruf: node products/screener/producer/build-europe.mjs [--root=.] [--out=screener/data]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { ecbEuroLayer, DATA_BRANCH_REF, FX_DIR, fetchDataBranch } from '../../../scripts/market/lib/europe-eur-layer.mjs';
import { attachFundamentals } from './europe-fundamentals.mjs';

const require = createRequire(import.meta.url);
const Calendar = require('../../../core/europe-exchange-calendar.js');
const Metrics = require('../../../screener/europe-close-metrics.js');
const EuropeDetail = require('../../../discover/engines/europe-detail.js');
const Exchanges = require('../../../core/exchanges.js');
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

   Quelle der Kurse wie bei der Aktienseite: quant/data/market/fx/ecb/ in der ausgelieferten Fassung, Datenzweig vor
   eingefrorener main-Kopie (Regel und Umsetzung in scripts/market/lib/europe-eur-layer.mjs, gemeinsam mit der
   Watchlist-Übersicht). Exporte bleiben für products/insights/snapshot.mjs, products/aktie/producer/reel-queue.mjs und Tests. */
export { DATA_BRANCH_REF, FX_DIR, fetchDataBranch };
export const fxLayer = ecbEuroLayer;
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
  /* Sektor und Branche wie die US-Zeilen (sec, sic2): discover/data/europe/classification.json (scripts/discover/build-europe-classification.mjs). */
  const clsPath = join(base, 'classification.json');
  const cls = existsSync(clsPath) ? ((await json(clsPath)).securities || {}) : {};
  let withSector = 0;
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
    /* Tagesveränderung wie die Europa-Aktienseite (europe-detail.js#lastSession: Schluss gegen den Vortagesschluss derselben,
       ggf. in Euro umgerechneten Reihe), in Prozent wie die übrigen Kursspalten. Für den Haupt-Screener (Owner 20.12.2026). */
    const day = EuropeDetail.lastSession(points);
    const r1d = day && typeof day.changePct === 'number' && Number.isFinite(day.changePct) ? Math.round(day.changePct * 100) / 100 : null;
    const cmp = dax ? Brief.daxComparison(await pagePoints(short, l.currency, fx), dax, Detail) : null;
    if (cmp) withDax++;
    rows.push({
      securityId: s.securityId, name: s.name, ticker: s.ticker, isin: s.isin, instrumentId: s.instrumentId || null, r1d,
      country: ia.issuerCountry || l.country || null, exchangeCountry: Exchanges.country(l.mic), exchange: Exchanges.label(l.mic) || l.mic, mic: l.mic, currency, ...(originalCurrency ? { originalCurrency } : {}), asOf: last,
      indexes: (s.indexes || []).map((x) => x.index),
      logoKey: s.logo && s.logo.status === 'LOGO_VALID' ? s.logo.key : null,
      href: '/discover/#/s/EUROPE/' + encodeURIComponent(s.securityId),
      ...Object.fromEntries(FIELDS.map((f) => [f, m.values[f] ?? null])),
      ...(cmp ? { dax: cmp } : {}),
      ...(cls[s.securityId] ? { sec: cls[s.securityId].sector, sic2: cls[s.securityId].sic2, sic4: cls[s.securityId].sic4 } : {}),
    });
    if (cls[s.securityId]) withSector++;
  }
  /* Geschaeftszahlen aus Fiscal.ai (Projektionen unter discover/data/europe/fundamentals), Betraege in Euro: Spalten wie im
     US-Universum (europe-fundamentals.mjs). Owner 20.12.2026. */
  const fundamentals = await attachFundamentals(rows, { root, fx });
  const asOf = rows.map((r) => r.asOf).sort().at(-1) || null;
  /* Vergleichskurs fuer die Geldfilter des Haupt-Screeners (Kurs, Boersenwert, Umsatz …): die US-Spalten stehen in US-Dollar, die
     Europa-Zeilen in Euro. Damit „Kurs > 20 $“ nicht Dollar mit Euro vergleicht, rechnet der Screener Euro-Betraege nur fuer den
     Vergleich mit genau einem EZB-Referenzkurs EUR/USD zum Kursstand um (zentraler FX-Layer, quant/engines/fx); angezeigt wird
     weiter Euro. Ohne Kurs kein Feld: Europa-Zeilen fallen dann aus Geldfiltern heraus, statt falsch verglichen zu werden. */
  const usd = fx && asOf ? fx.money(1, 'EUR', asOf, 'CURRENT_VALUE', { displayCurrency: 'USD' }) : null;
  const compare = usd && usd.available && usd.display && usd.display.currency === 'USD' && usd.display.value > 0 && usd.fx
    ? { currency: 'USD', perUnit: { EUR: usd.display.value }, asOf: usd.fx.asOf || null, source: usd.fx.source || 'ecb' } : null;
  const filled = Object.fromEntries(FIELDS.map((f) => [f, rows.filter((r) => r[f] !== null).length]));
  return {
    schema: SCHEMA, universeId: 'EUROPE', universeLabel: 'Europäische Aktien', asOf, count: rows.length,
    blocked: blocked.size, basis: 'RAW_UNADJUSTED', rule: Metrics.RULE, metricsVersion: Metrics.VERSION,
    catalogSha256: manifest.catalog?.sha256 || null, coverage: { ...filled, sector: withSector }, emptyReasons: reasons,
    currency: { display: 'EUR', convertedFromOther: converted, keptInListingCurrency: nativeKept, fxSource: 'EZB-Referenzkurse je Tag (quant/data/market/fx/ecb)', ...(fx && fx.fxStand ? { fxAsOf: fx.fxStand.asOf } : {}), ...(compare ? { compare } : {}) },
    /* returns: Renditen des Proxys bis zum Kursstand (Brief.daxReturns, dieselbe Rechnung wie row.dax) – eine Zahl fuer Reports. */
    ...(dax ? { benchmark: { id: 'DAX', proxy: Brief.DAX_PROXY, asOf: dax.to || null, rows: withDax, returns: Brief.daxReturns(dax, Detail, asOf) } } : {}), fundamentals, rows,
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
