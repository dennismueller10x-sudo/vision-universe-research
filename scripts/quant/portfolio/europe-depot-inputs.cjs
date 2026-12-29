'use strict';
// Europa-Titel als Kandidaten der Quant-Musterdepots (Owner-Regel 22.12.2026): europäische Aktien kommen ins Depot, wenn sie
// nach DENSELBEN Regeln qualifizieren wie US-Aktien, ohne Sonderbehandlung. Diese Datei liefert nur die Eingaben; Auswahl,
// Grenzen, Liquidität und Gewichtung bleiben unverändert portfolio-backtest.cjs#decide und portfolio-construction.cjs.
//
// Was je Europa-Titel in das Panel geht (gleiche Felder wie ein US-Titel aus model-portfolios.cjs#buildPanel):
// - Grundgesamtheit: Quant-Europa-Produktuniversum, nur eligible (quant/data/product/europe-quant-v1.json; Datenqualitäts-Tore
//   wie Lücken, Sprünge, Verzug). Gegenstück zu ELIGIBLE beim US-Universum.
// - Branche: Fama/French-12 aus dem SEC-SIC der Europa-Klassifikation (discover/data/europe/classification.json, gleiche
//   Taxonomie wie US, model-portfolios.cjs#ff12).
// - Kurse: Wochenschluss aus der veröffentlichten Europa-Reihe (scripts/technical/lib/ti-europe.mjs#europeWeekly: Split-
//   Bereinigung über core/europe-price-adjustment.js, nur echte Wochen, dieselben Tore wie Technical/Elliott), in USD über
//   den zentralen FX-Layer (quant/engines/fx, EZB-Referenzkurs je Tag, GBX über die Registry). Die Depots rechnen in USD
//   (Startkapital, Kosten, Mindestkurs 5 USD, Mindest-Börsenwert 300 Mio. USD, SPY-Kalender); dieselbe Währung für alle
//   Titel, damit Momentum, Risiko und Risikoparität dieselbe Größe messen wie bei US-Titeln.
// - Geschäftszahlen: discover/data/europe/fundamentals/<id>.json als Consumer-Dokument (quant/engines/europe-fundamental-doc.js,
//   Veröffentlichungsannahme wie Quant Europa), Geldwerte mit dem EZB-Kurs des Entscheidungstags in USD (ein Kurs für alle
//   Jahre: Margen und Wachstum bleiben unverändert, Renditen wie Gewinn/Börsenwert werden in einer Währung gebildet).
//   Aktienzahl: verwässerte durchschnittliche Aktienzahl des jüngsten Geschäftsjahres (wie der Börsenwert in Quant Europa;
//   eine ausstehende Aktienzahl führt die Projektion nicht).
// - Kein Tagesumsatz (dv): wie das US-Nur-Kurs-Panel; Liquidität dann über den Börsenwert (construction#liquidity).
// Fehlt etwas (Reihe, Branche, Kurs der letzten Woche, FX), fällt der Titel heraus und wird gezählt (fail-closed).
//
// Supertrader Europa ist NICHT betroffen (Schattenrechnung bis 18.01.2027); diese Datei gilt nur für die Quant-Musterdepots.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../../..');

const VERSION = 'europe-depot-inputs-1.0.0';
const EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
// Kennzahlen, die keine Geldbeträge sind (Stückzahlen); alles andere in der Consumer-Form ist ein Betrag.
const SHARE_METRICS = new Set(['diluted_weighted_average_shares', 'shares_outstanding', 'weighted_average_shares', 'basic_weighted_average_shares']);
const r6 = x => Math.round(x * 1e6) / 1e6;

let ti = null;
function tiEurope() { return ti || (ti = require(path.join(ROOT, 'scripts/technical/lib/ti-europe.mjs'))); }
function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }

/** FX-Layer mit USD als Zielwährung (Rates aus dataRoot). null, wenn keine EZB-Reihen vorliegen. */
function usdLayer(dataRoot) {
  const fx = tiEurope().fxLayer(dataRoot);
  if (fx) fx.setDisplayCurrency('USD');
  return fx;
}

/** Punkte [[Datum, Wert]] in Notierungseinheit unit -> USD mit dem EZB-Kurs je Tag; null ohne vollständige Umrechnung. */
function toUsd(fx, points, unit) {
  if (!points.length) return [];
  if (String(unit).toUpperCase() === 'USD') return points.map(p => [p[0], p[1]]);
  const c = fx ? fx.regionSeries(points, unit, 'US') : null;
  if (!c || !c.available || c.displayCurrency !== 'USD' || c.points.length !== points.length) return null;
  return c.points;
}

/**
 * Consumer-Dokument (Berichtswährung) -> Bündel für portfolio-pit-factors.cjs: Geldwerte in USD (Kurs des Stichtags),
 * shares_outstanding aus der verwässerten durchschnittlichen Aktienzahl. null ohne Währung oder Kurs.
 */
function usdBundle(doc, date, fx) {
  if (!doc || !doc.annual || !doc.currency) return null;
  const one = toUsd(fx, [[date, 1]], doc.currency);
  if (!one || !(one[0][1] > 0)) return null;
  const rate = one[0][1], annual = {};
  for (const [metric, rows] of Object.entries(doc.annual)) {
    annual[metric] = rows.map(r => (SHARE_METRICS.has(metric) ? r.slice() : [r[0], r[1], r[2], r[3] * rate, r[4], r[5], r[6]]));
  }
  if (!annual.shares_outstanding && annual.diluted_weighted_average_shares) annual.shares_outstanding = annual.diluted_weighted_average_shares.map(r => r.slice());
  return { schema: doc.schema, securityIds: doc.securityIds, currency: 'USD', reportingCurrency: doc.currency, fxToUsd: rate, fxDate: date,
    sharesBasis: 'DILUTED_WEIGHTED_AVERAGE_FY', columns: doc.columns, annual };
}

/**
 * Europa-Kandidaten für einen Entscheidungslauf.
 * @param {{dataRoot:string, today:string, decisionDate:string, calendar:string[], isoWeek:Function, ff12:Function}} a
 * @returns {{securities:object[], byId:Map, counts:object, isEurope:Function, closeOf:Function, state:string}}
 */
function load(a) {
  const dataRoot = a.dataRoot || ROOT;
  const counts = { universe: 0, eligible: 0, noSector: 0, noSeries: 0, fxUnavailable: 0, notInFinalWeek: 0, noFundamentals: 0, inPanel: 0, reasons: {} };
  const empty = state => ({ state, securities: [], byId: new Map(), counts, isEurope: () => false, closeOf: () => null });
  const quantFile = path.join(dataRoot, 'quant/data/product/europe-quant-v1.json');
  const manifestFile = path.join(dataRoot, 'discover/data/europe/manifest.json');
  if (!fs.existsSync(quantFile) || !fs.existsSync(manifestFile)) return empty('NO_EUROPE_DATA');
  const T = tiEurope(), fx = usdLayer(dataRoot);
  if (!fx) return empty('NO_FX');
  const fxEur = T.fxLayer(dataRoot); // Europa-Wochenreihe erst in Euro (wie Technical), dann in USD
  const manifest = readJson(manifestFile), catalog = T.europeCatalog(dataRoot);
  const clsFile = path.join(dataRoot, 'discover/data/europe/classification.json');
  const cls = fs.existsSync(clsFile) ? (readJson(clsFile).securities || {}) : {};
  const Doc = require(path.join(ROOT, 'quant/engines/europe-fundamental-doc.js'));
  const quant = readJson(quantFile);
  const weekIdx = new Map(a.calendar.map((d, i) => [a.isoWeek(d), i]));
  const T0 = a.calendar.length, lastIdx = a.calendar.findLastIndex(d => d <= a.decisionDate);
  const securities = [], byId = new Map();
  const count = r => { counts.reasons[r] = (counts.reasons[r] || 0) + 1; };

  for (const row of quant.rows || []) {
    counts.universe++;
    if (!row || !EU_ID.test(row.securityId || '') || row.eligible !== true) continue;
    counts.eligible++;
    const id = row.securityId, c = cls[id];
    const sector = c ? a.ff12(c.sic4) : null;
    if (!sector) { counts.noSector++; continue; }
    const w = T.europeWeekly(id, { root: dataRoot, manifest, fx: fxEur, catalog });
    if (!w.ok) { counts.noSeries++; count(w.reason); continue; }
    const eur = w.series.timestamps.map((d, k) => [String(d).slice(0, 10), w.series.close[k]]);
    const usd = toUsd(fx, eur, 'EUR');
    if (!usd) { counts.fxUnavailable++; continue; }
    const adj = new Float64Array(T0).fill(NaN);
    for (const [d, v] of usd) { const k = weekIdx.get(a.isoWeek(d)); if (k !== undefined && v > 0) adj[k] = v; }
    if (!(adj[lastIdx] > 0)) { counts.notInFinalWeek++; continue; }
    // Rohschluss = split-bereinigter Schluss: der Lauf liest ihn nur in der Entscheidungswoche (der jüngsten), in der beide gleich sind.
    const raw = Float64Array.from(adj);
    const fundFile = path.join(dataRoot, 'discover/data/europe/fundamentals', id + '.json');
    const doc = fs.existsSync(fundFile) ? Doc.toConsumerDoc(readJson(fundFile), a.decisionDate) : null;
    const bundle = doc ? usdBundle(doc, a.decisionDate, fx) : null;
    if (!bundle) counts.noFundamentals++;
    securities.push({ id, sector, mic: row.mic || T.EAI.micOf(id), region: 'EUROPE', adj, raw, dv: null, bundle, terminal: null, dqFlags: [] });
    byId.set(id, { securityId: id, ticker: row.ticker, name: row.name || null, region: 'EUROPE', mic: row.mic || null, currency: row.currency || null });
    counts.inPanel++;
  }

  const { isEurope, closeOf } = publishedCloses(dataRoot, { manifest, fx });
  return { state: 'LOADED', securities, byId, counts, isEurope, closeOf };
}

/**
 * Veröffentlichte Europa-Tagesschlüsse in USD (für Aufnahme, Bewertung und Kursmarken; auch die KI-Depots nutzen das).
 * Jüngster veröffentlichter Tagesschluss <= today (split-bereinigt wie die US-Reihe discover-series,
 * core/europe-price-adjustment.js), in USD mit dem EZB-Kurs desselben Tages. Gesperrte Titel: kein Kurs.
 * points(id, from, to): alle Schlüsse in (from, to] in USD; null, wenn ein Tag nicht umrechenbar ist (fail closed).
 */
function publishedCloses(dataRoot = ROOT, { manifest = null, fx = null } = {}) {
  const T = tiEurope();
  const manifestFile = path.join(dataRoot, 'discover/data/europe/manifest.json');
  const man = manifest || (fs.existsSync(manifestFile) ? readJson(manifestFile) : { series: {} });
  const layer = fx || usdLayer(dataRoot);
  const Adjust = require(path.join(ROOT, 'core/europe-price-adjustment.js'));
  const docs = new Map(), cache = new Map();
  function adjusted(id) {
    if (docs.has(id)) return docs.get(id);
    let out = null;
    const binding = man.series && man.series[id];
    const url = binding && typeof binding.url === 'string' ? binding.url : '';
    if (!T.EAI.blockedReason(man, id) && url.startsWith('/discover/data/europe/') && !url.includes('..') && fs.existsSync(path.join(dataRoot, url.slice(1)))) {
      const s = readJson(path.join(dataRoot, url.slice(1)));
      const unit = String(s.quoteUnit || s.currency || '').toUpperCase();
      const pts = s.securityId === id && Array.isArray(s.points) ? Adjust.adjust(s.points, null, s.corporateActions).points.filter(p => p[1] > 0) : [];
      out = { unit, pts };
    }
    docs.set(id, out);
    return out;
  }
  function closeOf(id, today) {
    const key = id + '|' + today;
    if (cache.has(key)) return cache.get(key);
    let out = null;
    const a = adjusted(id);
    const last = a ? a.pts.filter(p => p[0] <= today).at(-1) : null;
    const usd = last && layer ? toUsd(layer, [last], a.unit) : null;
    if (usd && usd[0][1] > 0) out = { close: r6(usd[0][1]), date: last[0], currency: 'USD', local: { close: last[1], unit: a.unit }, fxRate: r6(usd[0][1] / last[1]) };
    cache.set(key, out);
    return out;
  }
  function points(id, from, to) {
    const a = adjusted(id);
    if (!a || !layer) return null;
    const usd = toUsd(layer, a.pts.filter(p => p[0] > from && p[0] <= to), a.unit);
    return usd ? usd.map(p => [p[0], r6(p[1])]) : null;
  }
  const isEurope = id => EU_ID.test(id || '') && !!(man.series && man.series[id]);
  return { isEurope, closeOf, points, unitOf: id => { const a = adjusted(id); return a ? a.unit : null; } };
}

module.exports = { VERSION, EU_ID, SHARE_METRICS, load, publishedCloses, usdBundle, toUsd, usdLayer };
