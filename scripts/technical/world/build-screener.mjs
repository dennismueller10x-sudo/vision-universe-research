#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE TECHNICAL — build-screener.mjs
   ERZEUGER DES TECHNICAL-SCREENER-DATENSATZES

   Eingaben (nur LESEND, alle bereits veroeffentlicht und kanonisch):
     quant/data/product/technical-signals-v1/<XX>.json.gz   Tagesbars + Features (Materialisierung)
     quant/data/market/discover-series-long/ref_*.json      Wochenschluesse (MAX)
     quant/data/market/discover-series/ref_SPY.json         Vergleichsreihe
     quant/data/product/universe-list-v1.json.gz            Namen
     quant/config/ticker-reuse-quarantine.json              belegte Ticker-Wiederverwendungen (ausgelassen,
                                                            gezaehlt in meta.skipped.IDENTITY_QUARANTINED)
   Ausgabe:
     technical/data/screener-v1.json   eine Zeile je Titel, spaltenbasiert
     technical/data/spark-v1.json      Mini-Kursverlauf je Titel (gleiche Reihenfolge wie screener.cols.s)
     technical/data/meta.json          Stand, Zaehler, Versionen, Gruende
     technical/data/stock/<XX>.json    Technical-Stand je Aktie in Kurzform (technical/engine/stock-summary.js),
                                       Scherbe = core/identity.js#shardKey; fuer andere Welten (Supertrader-Aktienseite)

   Kein Anbieterabruf, kein R2, keine Schluessel. Die Rechnung steckt in
   quant/engines/technical/screen-row.js (dieselbe Funktion koennte der
   Browser rufen). Ein Titel ohne Bundle (zu kurze Historie, Kalender)
   fehlt mit Grund in meta.json, er wird nicht geschaetzt.

   Aufruf:  node scripts/technical/world/build-screener.mjs [--out DIR] [--limit N] [--tickers A,B]
   ========================================================================= */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadIndex as loadCaConfirmations } from "../../market/lib/corporate-action-confirmations.mjs";
import { loadIdentityQuarantine, QUARANTINE_REASON } from "../lib/identity-quarantine.mjs";
import { EAI, fxLayer, europeCatalog, europeIds, europeManifest, EU_ID } from "../lib/ti-europe.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const Identity = require(join(root, "core/identity.js"));
const Staleness = require(join(root, "core/listing-staleness.js"));
const Canonical = require(join(root, "quant/engines/technical/canonical-bars.js"));
const Row = require(join(root, "quant/engines/technical/screen-row.js"));
const Query = require(join(root, "quant/engines/technical/technical-query.js"));
const Contract = require(join(root, "quant/engines/technical/screener-contract.js"));
const Indicators = require(join(root, "quant/engines/technical/indicators.js"));
const Formations = require(join(root, "quant/engines/technical/formations.js"));
const Model = require(join(root, "technical/engine/model.js"));
const StockSummary = require(join(root, "technical/engine/stock-summary.js"));
const Analysis = require(join(root, "quant/engines/technical/technical-analysis.js"));
const Product = require(join(root, "quant/engines/technical/product-materialization.js"));
const Europe = require(join(root, "technical/engine/europe.js"));
/* Belegte, nicht bereinigte Kapitalmassnahmen der Marktdaten-Domaene (Kennzeichnung "bestaetigt", screen-row 1.13.0). */
const caConfirmations = loadCaConfirmations(root);

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export const SCHEMA_VERSION = "vu-technical-screener-1.0.0";
export const SPARK_SCHEMA_VERSION = "vu-technical-spark-1.0.0";

function readJSON(path) { return JSON.parse(readFileSync(path, "utf8")); }
function readGz(path) { return JSON.parse(gunzipSync(readFileSync(path)).toString("utf8")); }

/** Tagesbars (Spalten) -> CanonicalBarSeries fuer die Formationserkennung. */
export function seriesOf(ticker, bars) {
  const rows = bars.timestamps.map((d, i) => ({ date: d, open: bars.open[i], high: bars.high[i], low: bars.low[i], close: bars.close[i], volume: bars.volume[i] }));
  return Canonical.fromRows(rows, { instrumentId: ticker, exchange: "US", currency: "USD", timeframe: "1D",
    priceSeriesType: "SPLIT_ADJUSTED", source: "tiingo", sourceRevision: "technical-signals-v1" });
}

/* Europaeische Aktien (Owner 21.12.2026): eine europaeische Aktie ist eine Aktie wie jede neu aufgenommene US-Aktie. Sie steht mit
   im Screener, in den Listen und Vorlagen, ohne eigene Seite. Rechnung wie im Chart (#/chart/EUROPE/<securityId>): die veroeffentlichte
   Europa-Kurshistorie (discover/data/europe, Pruefsumme im Manifest), Splitbereinigung und Tore aus core/europe-analysis-input.js, Euro
   ueber den zentralen FX-Layer (EZB-Referenzkurs je Tag; fehlt er, faellt nur der Nicht-Euro-Titel mit Grund weg), dann dieselben
   Engines wie die US-Materialisierung (technical/engine/europe.js#instrument) und dieselbe Zeile (screen-row.js). Schluessel ist die
   securityId (ref_SAP_DE_XETR), denn Europa-Kuerzel sind nicht eindeutig gegen US-Kuerzel; d = Boersenkuerzel (SAP.DE), cur = EUR.
   Tagesschluesse ohne echte Spanne (closeOnly): Kennzahlen, die Hoch/Tief brauchen, bleiben leer wie im Chart (keine Scheinwerte). */
export const EU_NEEDS_HL = ["adx", "supertrendUp", "psarUp", "aboveCloud", "aroonOsc", "stochK", "cci20", "williamsR", "insideBar", "nr7", "vortexBull",
  "choppiness14", "elderImpulse", "ulcer14", "distChandelierLong", "atrPct", "candleBullish", "candleBearish", "candleNeutral", "candleBullDays", "candleBearDays", "candleWindow"];
const EU_COUNTRY = { XETR: "DE", XFRA: "DE", XPAR: "FR", XAMS: "NL", XCSE: "DK", XWBO: "AT", XSWX: "CH", XMIL: "IT", XBRU: "BE", XLON: "GB", XMAD: "ES" };
/* Kursluecken brauchen Eroeffnung und Spanne: auf reinen Schlusskursen waere jede Tagesbewegung eine „Luecke“. */
const CLOSE_ONLY_NO_FORMATION = new Set(["GAP_UP", "GAP_DOWN"]);
export function blankCloseOnly(row) {
  for (const k of Object.keys(row)) {
    const b = k.split("@")[0];
    if (EU_NEEDS_HL.includes(b)) row[k] = null;
    else if (b.startsWith("formation") && Array.isArray(row[k])) row[k] = row[k].filter((x) => !CLOSE_ONLY_NO_FORMATION.has(Array.isArray(x) ? x[0] : x));
  }
}
export function europeRows(base, { benchmark, only, skipped, fx } = {}) {
  const manifest = europeManifest(base);
  if (!manifest) return [];
  const catalog = europeCatalog(base), layer = fx === undefined ? fxLayer(base) : fx, VT = { CanonicalBars: Canonical, Analysis, ProductMaterialization: Product };
  const out = [], skip = (r) => { const k = "EUROPE_" + r; skipped[k] = (skipped[k] || 0) + 1; };
  for (const id of europeIds(manifest)) {
    if (only && !only.has(id)) continue;
    if (EAI.blockedReason(manifest, id)) { skip("PUBLICATION_BLOCKED"); continue; }
    const binding = (manifest.history && manifest.history[id] && manifest.history[id].MAX) || manifest.series[id];
    const url = binding && typeof binding.url === "string" ? binding.url : "";
    const path = url.startsWith("/discover/data/europe/") && !url.includes("..") ? join(base, url.slice(1)) : null;
    if (!path || !existsSync(path)) { skip("SERIES_UNAVAILABLE"); continue; }
    const raw = readJSON(path);
    if (!raw || raw.securityId !== id || !Array.isArray(raw.points)) { skip("SERIES_INVALID"); continue; }
    const cur = String(raw.quoteUnit || raw.currency || "").toUpperCase();
    let series = raw;
    if (cur !== "EUR") {
      const conv = layer ? layer.regionSeries(raw.points, cur, "EUROPE") : null;
      if (!conv || !conv.available || !Array.isArray(conv.points) || conv.points.length !== raw.points.length) { skip("FX_UNAVAILABLE"); continue; }
      series = Object.assign({}, raw, { points: conv.points, currency: "EUR", quoteUnit: "EUR", ohlc: EAI.convertOhlc(raw, conv.points) });
    }
    const input = EAI.daily(series, { securityId: id });
    if (input.status !== "READY") { skip(input.reason || "NOT_READY"); continue; }
    const cat = catalog.get(id) || {};
    const ticker = cat.ticker || (raw.listingId ? String(raw.listingId).split(":").pop() : null) || id;
    try {
      const inst = Europe.instrument({ input, entry: { s: id, a: EAI.micOf(id) }, ticker, benchmark: null, original: cur === "EUR" ? null : cur }, VT);
      if (!inst.bars || !Array.isArray(inst.bars.close) || inst.bars.close.length < 60) { skip("INSUFFICIENT_BARS"); continue; }
      const wk = EAI.weekly(series, { securityId: id }), bundle = inst.bundle || null;
      const bars = inst.bars;
      const row = Row.computeRow({
        ticker: id, name: cat.name || cat.companyName || raw.name || ticker, securityId: id,
        bars, series: Canonical.fromRows(bars.timestamps.map((d, i) => ({ date: d, open: bars.open[i], high: bars.high[i], low: bars.low[i], close: bars.close[i], volume: bars.volume[i] })),
          { instrumentId: id, exchange: EAI.micOf(id) || "EUROPE", currency: "EUR", timeframe: "1D", priceSeriesType: "SPLIT_ADJUSTED", source: "europe", sourceRevision: "technical-europe" }),
        features: bundle && bundle.featuresAtCutoff || null, structure: bundle && bundle.structure && bundle.structure.state || null,
        weekly: wk.status === "READY" ? wk.points : null, multiTimeframe: input.closeOnly ? null : bundle && bundle.multiTimeframe || null,
        chartSeries: bundle && bundle.chartSeries || null, benchmark, universeAsOf: null, caConfirmations: null
      });
      if (input.closeOnly) blankCloseOnly(row);
      if (!bundle) row.noBundle = true;
      const tail = Staleness.tailRun(bars.timestamps.map((d, i) => [d, bars.close[i]]));
      row.frozenSince = tail && tail.run >= Staleness.DEFAULTS.dailyMinRun ? tail.since : null;
      Object.assign(row, { d: ticker, cur: "EUR", rg: "EU", co: EU_COUNTRY[EAI.micOf(id)] || null });
      out.push(row);
    } catch (e) { skip("ROW_FAILED"); }
  }
  return out;
}

/** Felder, die bei eingefrorener Reihe leer sind (SCREENER_FRESHNESS.md): alle Abfragefelder ausser Kurs und Datenqualitaet. */
export function analyticFields() {
  return Query.FIELDS.filter((f) => f.group !== "Kurs" && f.group !== "Datenqualität").map((f) => f.id);
}

/** Spaltenform: jede Zeileneigenschaft wird eine Spalte; fehlende Werte null. */
export function toColumns(rows) {
  const keys = new Set();
  rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
  const cols = {};
  [...keys].sort().forEach((k) => { cols[k] = rows.map((r) => (r[k] === undefined ? null : r[k])); });
  return cols;
}

export function build(options = {}) {
  const base = options.root || root;
  const signalsDir = join(base, "quant/data/product/technical-signals-v1");
  const longDir = join(base, "quant/data/market/discover-series-long");
  const names = new Map();
  const listPath = join(base, "quant/data/product/universe-list-v1.json.gz");
  if (existsSync(listPath)) for (const e of readGz(listPath).entries || []) names.set(e.s, e.n);
  const spyPath = join(base, "quant/data/market/discover-series/ref_SPY.json");
  const spy = existsSync(spyPath) ? readJSON(spyPath) : null;
  const benchmark = spy && Array.isArray(spy.points) ? { dates: spy.points.map((p) => p[0]), close: spy.points.map((p) => p[1]), asOf: spy.asOf } : null;

  const shards = readdirSync(signalsDir).filter((f) => /^[A-Z0-9_-]{2}\.json\.gz$/.test(f))  /* "C-", "F-", "T-": Vorzugsaktien (product-materialization.shardKey) */.sort();
  const only = options.tickers ? new Set(options.tickers) : null;
  /* Ticker-Wiederverwendung (IDENTITY_QUARANTINED): Name und Stamm beschreiben das alte Unternehmen, der Kurs einen ETF.
     Kein Screener-Eintrag unter falscher Identitaet; der Grund wird gezaehlt (DQ-TW-4). */
  const quarantine = loadIdentityQuarantine(base);
  const rows = [], skipped = {};
  let generatedFrom = null;
  for (const file of shards) {
    const shard = readGz(join(signalsDir, file));
    generatedFrom = generatedFrom && generatedFrom > shard.generatedAt ? generatedFrom : shard.generatedAt;
    for (const ticker of Object.keys(shard.instruments).sort()) {
      if (only && !only.has(ticker)) continue;
      if (options.limit && rows.length >= options.limit) break;
      const inst = shard.instruments[ticker];
      if (quarantine.has(Identity.securityIdForTicker(ticker))) { skipped[QUARANTINE_REASON] = (skipped[QUARANTINE_REASON] || 0) + 1; continue; }
      const reason = !inst || inst.isMock || inst.dataMode !== "real" ? "NOT_REAL_DATA"
        : !inst.bars || !Array.isArray(inst.bars.close) || inst.bars.close.length < 60 ? "INSUFFICIENT_BARS"
        : inst.priceSeriesType !== "SPLIT_ADJUSTED" ? "NOT_SPLIT_ADJUSTED" : null;
      if (reason) { skipped[reason] = (skipped[reason] || 0) + 1; continue; }
      const securityId = Identity.securityIdForTicker(ticker);
      const longPath = join(longDir, securityId + ".json");
      const long = existsSync(longPath) ? readJSON(longPath) : null;
      const weekly = long && long.priceSeriesType === "SPLIT_ADJUSTED" && Array.isArray(long.points) ? long.points : null;
      const bundle = inst.bundle || null;
      try {
        const row = Row.computeRow({
          ticker, name: names.get(ticker) || null, securityId,
          bars: inst.bars, series: seriesOf(ticker, inst.bars),
          features: bundle && bundle.featuresAtCutoff || null,
          structure: bundle && bundle.structure && bundle.structure.state || null,
          weekly, multiTimeframe: bundle && bundle.multiTimeframe || null, chartSeries: bundle && bundle.chartSeries || null,
          benchmark, universeAsOf: options.universeAsOf || null, caConfirmations: caConfirmations[securityId] || null
        });
        if (!bundle) row.noBundle = true;
        /* Eingefrorenes Kursende (core/listing-staleness.js, dieselbe Schwelle wie DQ-PX-6): erster Tag des
           gleichen Schlusses im Fenster der Tagesbars. */
        const tail = Staleness.tailRun(inst.bars.timestamps.map((d, i) => [d, inst.bars.close[i]]));
        row.frozenSince = tail && tail.run >= Staleness.DEFAULTS.dailyMinRun ? tail.since : null;
        rows.push(row);
      } catch (e) {
        const code = "ROW_FAILED";
        skipped[code] = (skipped[code] || 0) + 1;
      }
    }
  }
  if (options.europe !== false && !options.limit && (!only || [...only].some((t) => EU_ID.test(t)))) rows.push(...europeRows(base, { benchmark, only, skipped, fx: options.fx }));
  /* Stichtag des Universums = haeufigster letzter Bar; "fresh" danach setzen (keine Uhrzeit, reproduzierbar). */
  const freq = {};
  rows.forEach((r) => { freq[r.asOf] = (freq[r.asOf] || 0) + 1; });
  const asOf = Object.keys(freq).sort((a, b) => freq[b] - freq[a] || (a < b ? 1 : -1))[0] || null;
  /* Veraltete Titel: keine Ereignisse und keine Stichtagszustaende (screen-row.js#markStale, SCREENER_FRESHNESS.md). */
  /* Analysefelder = Abfragekatalog ohne Kurs und Datenqualitaet; bei eingefrorener Reihe alle leer. */
  const analytic = analyticFields();
  rows.forEach((r) => {
    r.fresh = r.asOf === asOf && !r.frozenSince;
    if (r.frozenSince) Row.markFrozen(r, r.frozenSince, analytic);
    else if (!r.fresh) Row.markStale(r);
  });
  /* RS-Rang (AP8 L4): Querschnitt ueber aktuelle Titel mit gueltigem rs6m, nach der Frische-Markierung. */
  Row.rankRs(rows);
  rows.sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));

  /* Quelle der Wochen-/Monatswerte nur als Zaehlung in meta, nicht als Spalte. */
  const mtfFromHistory = rows.filter((r) => r.mtfSource === "DAILY_HISTORY").length;
  rows.forEach((r) => { delete r.mtfSource; });

  const versions = { row: Row.ROW_VERSION, query: Query.QUERY_VERSION, indicators: Indicators.INDICATORS_VERSION, formations: Formations.ENGINE_VERSION };
  const artifact = { schemaVersion: SCHEMA_VERSION, asOf, generatedFrom, versions, benchmark: benchmark ? { ticker: "SPY", asOf: benchmark.asOf } : null,
    count: rows.length, cols: toColumns(rows) };
  /* Mini-Kursverlauf der Trefferkarten (21 % des Datensatzes, gzip) in eine eigene Datei: Die erste Vorlage braucht ihn
     nicht zum Filtern; Chart Studio laedt ihn nach dem ersten Bild (Vertrag 1.2.0, B4 Completion 2.0). */
  const spark = { schemaVersion: SPARK_SCHEMA_VERSION, asOf, count: rows.length, s: artifact.cols.s, spark: artifact.cols.spark };
  delete artifact.cols.spark;
  const formationCounts = {};
  rows.forEach((r) => (r.formations || []).forEach(([type, state]) => { const k = type + ":" + state; formationCounts[k] = (formationCounts[k] || 0) + 1; }));
  const meta = {
    schemaVersion: "vu-technical-meta-1.0.0", asOf, generatedFrom, versions,
    counts: { rows: rows.length, europe: rows.filter((r) => r.rg === "EU").length, fresh: rows.filter((r) => r.fresh).length, stale: rows.filter((r) => !r.fresh).length,
      withVolume: rows.filter((r) => r.hasVolume).length, withWeekly: rows.filter((r) => r.weeks >= 40).length,
      with200Weeks: rows.filter((r) => r.newHigh200w !== null).length, noBundle: rows.filter((r) => r.noBundle).length,
      suspectJump: rows.filter((r) => r.suspectJumpAt).length,
      suspectJumpConfirmed: rows.filter((r) => r.suspectJumpStatus === "CONFIRMED").length,
      weeklyMonthlyFromDailyHistory: mtfFromHistory },
    /* formations zählt Formationen, patterns Aktien je Musterauswahl (gleich der Trefferliste des Screeners). */
    skipped, formations: formationCounts, patterns: Model.patternStocks(rows),
    sources: {
      daily: "quant/data/product/technical-signals-v1 (Materialisierung, SPLIT_ADJUSTED, 270 Tagesbars + Vollhistorien-Features)",
      europe: "discover/data/europe (manifest.json, series-long; core/europe-analysis-input.js, Euro ueber quant/data/market/fx/ecb), technical/engine/europe.js#instrument",
      weekly: "quant/data/product/technical-signals-v1 bundle.multiTimeframe (Wochen/Monat aus der vollen Tageshistorie, OHLCV); Ersatz: quant/data/market/discover-series-long (Wochenschluesse, SPLIT_ADJUSTED)",
      benchmark: "quant/data/market/discover-series/ref_SPY.json",
      names: "quant/data/product/universe-list-v1.json.gz",
      identityQuarantine: quarantine.file
    },
    producer: "scripts/technical/world/build-screener.mjs",
    paths: { screener: "/technical/data/screener-v1.json", spark: "/technical/data/spark-v1.json", index: "/technical/data/index-v1.json", chart: "/quant/data/product/technical-signals-v1/by-ticker/<T>.json.gz",
      stock: StockSummary.DIR + "<shardKey>.json" }
  };
  return { artifact, meta, spark };
}

/**
 * Technical-Stand je Aktie (technical/engine/stock-summary.js) nach DIR/stock/<XX>.json. Scherben, die es nicht mehr gibt,
 * werden entfernt (nur Dateien im Format <XX>.json). Bei einem Vertragsverstoss wird nichts geschrieben.
 * @returns {{ shards: number, stocks: number, maxBytes: number, errors: string[] }}
 */
export function writeStockSummary(out, artifact) {
  /* Je-Aktie-Stand nur fuer US-Kuerzel (Leser: Identity.shardKey(Kuerzel)); europaeische Zeilen (rg EU) zeigt der Chart selbst. */
  const eu = artifact.cols.rg ? artifact.cols.rg.map((v) => v === "EU") : null;
  if (eu && eu.some(Boolean)) {
    const cols = {};
    for (const k of Object.keys(artifact.cols)) cols[k] = artifact.cols[k].filter((_, i) => !eu[i]);
    artifact = { ...artifact, cols, count: cols.s.length };
  }
  const { shards, count } = StockSummary.build(artifact);
  const errors = [];
  let maxBytes = 0;
  const bodies = {};
  for (const key of Object.keys(shards).sort()) {
    StockSummary.check(shards[key], key).forEach((e) => errors.push(key + ": " + e));
    const body = JSON.stringify(shards[key]);
    if (body.length > StockSummary.SHARD_BUDGET) errors.push(key + ": BUDGET " + body.length);
    maxBytes = Math.max(maxBytes, body.length);
    bodies[key] = body;
  }
  if (errors.length) return { shards: 0, keys: [], stocks: 0, maxBytes, errors };
  const dir = join(out, "stock");
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^[A-Z0-9_]{1,2}\.json$/.test(f) && !bodies[f.slice(0, -5)]) rmSync(join(dir, f));
  for (const key of Object.keys(bodies)) writeFileSync(join(dir, key + ".json"), bodies[key]);
  return { shards: Object.keys(bodies).length, keys: Object.keys(bodies), stocks: count, maxBytes, errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = arg("--out", join(root, "technical/data"));
  const limit = Number(arg("--limit", "0")) || 0;
  const tickers = arg("--tickers", "") ? arg("--tickers").split(",") : null;
  const started = Date.now();
  const { artifact, meta, spark } = build({ limit, tickers });
  meta.runtimeSec = Math.round((Date.now() - started) / 1000);
  /* Datenvertrag (docs/technical/DATA_CONTRACT.md): bei einem Verstoss wird nichts geschrieben, der letzte gueltige Stand bleibt. */
  const index = Model.homeIndex(artifact, spark), verdict = Contract.check(artifact, meta, index, spark);
  if (!verdict.ok) {
    console.error("Datenvertrag verletzt (" + Contract.CONTRACT_VERSION + "): " + JSON.stringify(verdict.counts));
    verdict.errors.slice(0, 20).forEach((e) => console.error("  " + JSON.stringify(e)));
    process.exit(2);
  }
  mkdirSync(out, { recursive: true });
  /* Je-Aktie-Scherben nur aus einem vollen Lauf: ein Teillauf (--limit/--tickers) wuerde fehlende Aktien loeschen.
     Vor dem Screener geschrieben: ein Vertragsverstoss bricht ab, bevor irgendetwas ueberschrieben ist. */
  if (!limit && !tickers) {
    const st = writeStockSummary(out, artifact);
    if (st.errors.length) { console.error("Je-Aktie-Stand verletzt den Vertrag: " + st.errors.slice(0, 10).join(" | ")); process.exit(2); }
    console.log(`Technical je Aktie: ${st.stocks} Aktien in ${st.shards} Scherben, groesste ${st.maxBytes} Bytes -> ${join(out, "stock")}`);
    /* Leser fragen nur Scherben an, die hier stehen (keine vergebliche Anfrage, kein 404 fuer ein Kuerzel ohne Scherbe). */
    meta.stock = { schema: StockSummary.SCHEMA, count: st.stocks, shards: st.keys };
  }
  writeFileSync(join(out, "screener-v1.json"), JSON.stringify(artifact));
  writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 1) + "\n");
  writeFileSync(join(out, "index-v1.json"), JSON.stringify(index));
  writeFileSync(join(out, "spark-v1.json"), JSON.stringify(spark));
  console.log(`Technical-Screener: ${meta.counts.rows} Titel, Stand ${meta.asOf}, ${meta.runtimeSec}s -> ${out}`);
  /* Historische Evidenz der Formationen (beschreibend, kausal); bei --limit/--tickers uebersprungen, damit Teilaeufe schnell bleiben. */
  if (!limit && !tickers && process.argv.indexOf("--no-evidence") < 0) {
    const ev = await import("./formation-evidence.mjs");
    const r = ev.buildAndWrite(join(out, "formation-evidence.json"));
    console.log(`Formations-Evidenz: ${r.detections} Erkennungen, ${r.titles} Titel, ${r.runtimeSec}s`);
    /* Historische Beobachtung zu Indikator-Ereignissen und Kerzenmustern (AP6, beschreibend, docs/technical/SIGNAL_EVIDENCE.md) */
    const se = await import("./signal-evidence.mjs");
    const s = await se.buildAndWrite(join(out, "signal-evidence.json"));
    console.log(`Signal-Evidenz: ${s.indicators.length} Indikator-Ereignisse, ${s.candles.length} Kerzenmuster, ${s.runtimeSec}s`);
  }
  console.log("Uebersprungen:", JSON.stringify(meta.skipped));
}
