/* =========================================================================
   VISION UNIVERSE — europe-product-columns.mjs     (Europa in Watchlist, Screener, Reports)

   Eine Stelle, an der die Auslieferungs-Erzeuger die bereits veroeffentlichten Europa-Daten je Titel lesen
   (Owner 21.12.2026: europaeische Aktien zeigen in Watchlist, Screener, Reports und Mein-Dashboard dieselben Daten
   wie US-Aktien, soweit sie veroeffentlicht vorliegen). Gelesen, nie neu gerechnet:
     Quant      quant/data/product/europe-quant-v1.json (Erzeuger build-europe-quant.mjs): sieben Faktoren mit Wert und
                Stufe, nur fuer Titel mit eligible=true (dasselbe Tor wie die Quant-Europa-Aktienseite und
                scripts/core/stock-availability.mjs). Normierung im Europa-Universum (keine Branchenklassifikation).
     Chartbild  quant/data/technical-intelligence/v3/europe/index.json: Ausblick, Struktur, Elliott-Klarheit.
     Elliott    quant/data/technical-intelligence/v3/europe/<securityId>.json.gz: Hauptlesart (pro.elliott.primary),
                dieselbe Form wie die US-Scherben.
     Kurs       discover/data/europe/series-long bzw. series (Erzeuger europe-discover-publication), Splits ueber
                core/europe-price-adjustment.js, in Euro ueber den zentralen FX-Layer (europe-eur-layer.mjs).
   Gerechnet wird nur mit den Funktionen, die US-Aktien schon nutzen:
     closeTechnicals  products/screener/producer/build-universe.mjs#indicators (RSI 14, MACD, SMA50/200, EMA21,
                      Bollinger, Woche, laufendes Jahr) plus Abstand zur 200-Tage-Linie und 52-Wochen-Hoch auf
                      Schlusskursen (die Europa-Reihe traegt kein Tageshoch fuer alle Tage und kein Volumen).
     relativeStrength discover/engines/europe-detail.js#benchmarkComparison (Log-Renditen-Differenz wie die US-Engine)
                      gegen den DAX (discover/data/europe/benchmark/dax.json, ETF-Proxy EXS1), Punktzahl ueber
                      discover/engines/scoring.js#composite mit discover/methodology/discover-v1.json#relativeStrengthScore
                      und Rang ueber scoring.js#percentileScale im Europa-Universum (US: gegen SPY im US-Universum).
     sector           Fiscal-Berichtsvorlage der Fundamentaldatei (discover/data/europe/fundamentals/<id>.json,
                      fetch.reportingTemplate): Banken, Kapitalmarkt und Versicherer -> fin, Immobilien -> estate,
                      Versorger -> util (Schluessel wie products/screener/producer/sic.mjs#SECTORS). Die Vorlage
                      "Standard" sagt nichts ueber die Branche: dort bleibt der Sektor leer, nichts wird geraten.
   ========================================================================= */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { indicators } from '../../../products/screener/producer/build-universe.mjs';

const require = createRequire(import.meta.url);
const FE = require('../../../quant/engines/factor-evidence.js');
const Adjust = require('../../../core/europe-price-adjustment.js');
const Detail = require('../../../discover/engines/europe-detail.js');
const Scoring = require('../../../discover/engines/scoring.js');

export const VERSION = 'europe-product-columns-1.0.0';
export const FACTOR_ORDER = FE.FACTOR_ORDER.slice();
const BAND_IDS = FE.BANDS.map((b) => b.id);
const EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;

function readJson(root, rel) {
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  const b = readFileSync(p);
  return JSON.parse(rel.endsWith('.gz') ? gunzipSync(b) : b);
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Quant Europa: Map(securityId -> {asOf, factors: {id: {score, position, band}}, available}) und Metadaten. */
export function loadEuropeQuant(root) {
  const doc = readJson(root, 'quant/data/product/europe-quant-v1.json');
  if (!doc || doc.schema !== 'vu-europe-quant-1' || !Array.isArray(doc.rows)) return null;
  const bySecurity = new Map();
  for (const r of doc.rows) {
    if (!r || r.eligible !== true || !EU_ID.test(r.securityId || '')) continue;
    const factors = {};
    let available = 0;
    for (const id of FACTOR_ORDER) {
      const f = r.factors && r.factors[id];
      const score = f ? num(f.score) : null;
      if (score === null) { factors[id] = null; continue; }
      const band = BAND_IDS.includes(f.band) ? f.band : (FE.bandForPosition(f.position) || {}).id || null;
      factors[id] = { score, position: num(f.position), band };
      available++;
    }
    bySecurity.set(r.securityId, { asOf: r.asOf || doc.asOf || null, factors, available });
  }
  return { asOf: doc.asOf || null, version: doc.version || null, contract: doc.methodology && doc.methodology.contract || null,
    normalization: doc.methodology && doc.methodology.normalization || null, bySecurity };
}

/** Chartbild Europa (Index): Map(securityId -> Indexzeile) ohne zurueckgehaltene oder veraltete Zeilen. */
export function loadEuropeChartbild(root) {
  const idx = readJson(root, 'quant/data/technical-intelligence/v3/europe/index.json');
  if (!idx || !Array.isArray(idx.rows)) return null;
  const rows = new Map();
  for (const r of idx.rows) if (r && EU_ID.test(r.t || '') && !r.withheld && !r.stale) rows.set(r.t, r);
  return { schemaVersion: idx.schemaVersion || null, generatedAt: idx.generatedAt || null, reference: idx.reference || null, rows, index: idx };
}

/** Elliott-Hauptlesart je Europa-Titel aus seiner Chartbild-Datei (dieselbe Auswahl wie die US-Scherben in build-summary). */
export function europeElliott(root, securityId) {
  if (!EU_ID.test(securityId || '')) return null;
  let part;
  try { part = readJson(root, 'quant/data/technical-intelligence/v3/europe/' + securityId + '.json.gz'); } catch { return null; }
  if (!part || !part.instruments) return null;
  const x = part.instruments[securityId] || Object.values(part.instruments)[0];
  if (!x || x.withheld) return null;
  const e = x.pro && x.pro.elliott, pr = e && e.primary;
  if (!pr || !pr.pattern) return null;
  const w = pr.currentWave || {};
  return { status: e.status || null, pattern: pr.pattern, direction: pr.direction || null, complete: pr.complete ? 1 : 0,
    wave: w.label || null, waveStatus: w.status || null, asOf: typeof x.asOf === 'string' ? x.asOf.slice(0, 10) : null };
}

/** Veroeffentlichte Europa-Reihe eines Listings, splitbereinigt und (wenn moeglich) in Euro. Wie build-europe.mjs. */
export function europePoints(root, securityId, currency, fx, { long = true } = {}) {
  const base = 'discover/data/europe/';
  const rel = long && existsSync(join(root, base + 'series-long/' + securityId + '.json')) ? base + 'series-long/' + securityId + '.json'
    : existsSync(join(root, base + 'series/' + securityId + '.json')) ? base + 'series/' + securityId + '.json' : null;
  if (!rel) return null;
  const series = readJson(root, rel);
  if (!series || series.securityId !== securityId || series.currency !== currency || (series.quoteUnit && series.quoteUnit !== currency)) return null;
  let points = Adjust.adjust(series.points || [], null, series.corporateActions).points, cur = currency, originalCurrency = null;
  if (cur !== 'EUR') {
    const eur = fx ? fx.regionSeries(points, cur, 'EUROPE') : null;
    if (eur && eur.available && eur.points.length === points.length) { points = eur.points; originalCurrency = eur.quoteUnit || cur; cur = eur.displayCurrency; }
  }
  return points.length ? { points, currency: cur, originalCurrency } : null;
}

/** Kennzahlen auf Schlusskursen (dieselbe Rechnung wie fuer US-Aktien, siehe Kopf). points: [[Datum, Schluss], ...] */
export function closeTechnicals(points) {
  const ind = indicators(points);
  const out = { ...ind, distSma200: null, aboveSma200: null, newHigh52w: null, distHigh52w: null, asOf: null };
  if (!Array.isArray(points) || !points.length) return out;
  const closes = points.map((p) => p[1]);
  if (closes.some((v) => !(num(v) > 0))) return out;
  const last = closes[closes.length - 1];
  out.asOf = points[points.length - 1][0];
  if (closes.length >= 200) {
    const s200 = closes.slice(-200).reduce((a, b) => a + b, 0) / 200;
    out.distSma200 = last / s200 - 1;
    out.aboveSma200 = last > s200;
  }
  if (closes.length >= 252) {
    const hi = Math.max(...closes.slice(-252));
    out.distHigh52w = last / hi - 1;
    out.newHigh52w = last >= hi;
  }
  return out;
}

/** Relative Staerke gegen den DAX: Punktzahl (0..100) aus 3, 6 und 12 Monaten; null ohne Vergleich. */
let RS_CONFIG = null;
export function relativeStrengthScore(root, points, daxDoc) {
  if (!daxDoc || daxDoc.benchmark !== 'DAX' || !Array.isArray(daxDoc.points) || !Array.isArray(points) || points.length < 2) return null;
  if (!RS_CONFIG) RS_CONFIG = JSON.parse(readFileSync(join(root, 'discover/methodology/discover-v1.json'), 'utf8')).relativeStrengthScore;
  const cmp = Detail.benchmarkComparison(points, daxDoc.points);
  const res = Scoring.composite(RS_CONFIG, cmp.metrics);
  return res.status === 'SCORED' ? res.score : null;
}
/** Rang 0..100 je Wert im Europa-Universum (scoring.js#percentileScale, wie relativeStrengthPercentile bei US). */
export function percentiles(values) {
  const scale = Scoring.percentileScale(values);
  return values.map((v) => (num(v) === null ? null : Math.round(scale(v) * 100) / 100));
}

/** Sektor-Schluessel aus der Fiscal-Berichtsvorlage (siehe Kopf); null fuer "Standard" oder ohne Datei. */
export const SECTOR_OF_TEMPLATE = Object.freeze({ Financials: 'fin', Insurance: 'fin', 'Capital Markets': 'fin', 'Real Estate': 'estate', Utilities: 'util' });
export function europeSector(root, securityId) {
  const p = EU_ID.test(securityId || '') ? readJson(root, 'discover/data/europe/fundamentals/' + securityId + '.json') : null;
  const t = p && p.fetch && p.fetch.reportingTemplate;
  return Object.hasOwn(SECTOR_OF_TEMPLATE, t || '') ? SECTOR_OF_TEMPLATE[t] : null;
}

export function readDax(root) {
  const d = readJson(root, 'discover/data/europe/benchmark/dax.json');
  return d && d.benchmark === 'DAX' && Array.isArray(d.points) ? d : null;
}
