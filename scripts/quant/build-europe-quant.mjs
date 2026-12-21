#!/usr/bin/env node
/* =========================================================================
   Quant Europa: Eignung und Kursfaktoren der europaeischen Titel.

   Liest nur committete Daten, ruft keinen Anbieter auf:
     discover/data/europe/{manifest,catalog,calendar}.json, series-long/*.json
       (gelesen ueber core/europe-market-data.js#getPriceSeries, Bereich MAX,
       mit Hash-Pruefung der Manifest-Bindung wie im Browser)
     discover/data/europe/benchmark/dax.json (DAX ueber EXS1, sobald vorhanden)
     discover/data/europe/fundamentals/<securityId>.json (Geschaeftszahlen aus
       Fiscal.ai, Anzeige-Projektion; ueber quant/engines/europe-fundamental-doc.js
       mit angenommenem Veroeffentlichungsdatum in ein Consumer-Dokument,
       Rohwerte aus quant/engines/fundamental-inputs.js#compute)
     quant/methodology/quant-v2.json (Komponenten, Gewichte, Mindestwerte)

   Schreibt genau eine Datei: <out>/europe-quant-v1.json (Standard
   quant/data/product). Keine US-Datei wird gelesen, um sie zu aendern, und
   keine geschrieben: der US-Lauf (build-factor-evidence.mjs) bleibt
   unberuehrt. Ohne Uhrzeit im Ergebnis: dieselben Eingaben ergeben
   dieselben Bytes.

   node scripts/quant/build-europe-quant.mjs [--out quant/data/product] [--now ISO] [--root .]
   ========================================================================= */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fxLayer } from "../technical/lib/ti-europe.mjs";

const require = createRequire(import.meta.url);
const ROOT_DEFAULT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA = "vu-europe-quant-1";
export const FILE = "europe-quant-v1.json";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function boundJson(root, binding) {
  if (!binding || typeof binding.url !== "string" || !binding.url.startsWith("/discover/data/europe/") || binding.url.includes("..")) throw Error("EUROPE_BINDING_INVALID");
  const bytes = readFileSync(join(root, binding.url.slice(1)));
  if (sha(bytes) !== binding.sha256) throw Error("EUROPE_ARTIFACT_HASH_MISMATCH:" + binding.url);
  return JSON.parse(bytes.toString("utf8"));
}

/* DAX-Vergleichsreihe (scripts/marketstack/europe-benchmark.mjs, #3099). Nur mit gueltiger Manifest-Bindung. */
export function loadBenchmark(root, manifest) {
  const b = manifest.benchmark;
  if (!b || b.id !== "DAX") return { state: "UNAVAILABLE", reason: "BENCHMARK_NOT_PUBLISHED", series: null };
  try {
    const data = boundJson(root, b);
    const points = Array.isArray(data.points) ? data.points : [];
    if (data.currency !== "EUR" || points.length < 250) return { state: "UNAVAILABLE", reason: "BENCHMARK_INVALID", series: null };
    return { state: "AVAILABLE", reason: null, proxy: data.proxy?.providerSymbol ?? b.proxy ?? null, from: points[0][0], to: points.at(-1)[0],
      series: { dates: points.map((p) => p[0]), closes: points.map((p) => p[1]) } };
  } catch (error) {
    return { state: "UNAVAILABLE", reason: String(error.message || error).split(":")[0], series: null };
  }
}

/* Kompakt fuer die Seite: Komponenten als {id: [Rohwert, Perzentil]}, Zustand nur, wenn nicht verfuegbar. */
/* Fehlt ein Perzentil, steht als drittes Feld der Grund (nur bei Fundamentalfaktoren gesetzt). Vorlage, wenn eine Branchenvorlage rechnet. */
export function compactFactors(factors) {
  const out = {};
  const rawOf = (c) => (c.raw === null ? null : Math.round(c.raw * 1e4) / 1e4);
  const comp = (c) => [c.id, c.state === "AVAILABLE" ? [rawOf(c), c.score] : [rawOf(c), null, c.reason || "INPUT_NOT_MATERIALIZED"]];
  for (const [id, f] of Object.entries(factors)) {
    const extra = f.template ? { template: f.template } : {};
    out[id] = f.state === "AVAILABLE"
      ? { score: f.score, position: f.position, band: f.band, bandLabel: f.bandLabel, availableWeight: f.availableWeight, ...extra,
          components: Object.fromEntries(f.components.map(comp)) }
      : { state: f.state, reason: f.reason, availableWeight: f.availableWeight ?? 0, ...extra, components: Object.fromEntries(f.components.map(comp)) };
  }
  return out;
}

const shiftDays = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);

/**
 * Alle europaeischen Titel mit geprueften Reihen, Kalender und Eignung (Quant-Tor). Gemeinsamer Leser fuer
 * Quant Europa und den Supertrader-Schattenlauf (scripts/supertrader/source-faithful/research/europe-shadow-run.mjs).
 * Rueckgabe: { titles: [{security, listing, row, points, raw, alreadyAdjusted, sessions, verdict}], benchmark }.
 */
export async function loadEuropeTitles({ root = ROOT_DEFAULT, now = new Date().toISOString() } = {}) {
  const Core = require(join(root, "core/europe-market-data.js"));
  const SessionProof = require(join(root, "core/europe-session-proof.js"));
  const Calendar = require(join(root, "core/europe-exchange-calendar.js"));
  const EuropeQuant = require(join(root, "quant/engines/europe-quant.js"));
  const base = join(root, "discover/data/europe");
  const manifest = JSON.parse(readFileSync(join(base, "manifest.json"), "utf8"));
  let catalog = boundJson(root, manifest.catalog);
  const calendar = boundJson(root, manifest.calendar);
  catalog = SessionProof.refreshCatalog(catalog, calendar, { now });
  const rawById = new Map();
  const client = Core.create({ catalog, rights: manifest.rights, audience: "public", usClient: {}, now,
    loadSeries: async (request) => {
      const binding = manifest.history?.[request.securityId]?.[request.range];
      if (!binding || request.basis !== "RAW_UNADJUSTED") throw Error("EUROPE_SERIES_NOT_PUBLISHED");
      const data = boundJson(root, binding);
      rawById.set(request.securityId, data);
      return data;
    } });
  const benchmark = loadBenchmark(root, manifest);
  const fx = fxLayer(root);
  const nowMs = Date.parse(now);
  const titles = [];
  for (const security of catalog.securities) {
    const listing = (security.listings || []).find((l) => l.listingId === security.primaryListingId) || security.listings?.[0] || {};
    const isinCountry = /^[A-Z]{2}/.test(security.isin || "") ? security.isin.slice(0, 2) : null;
    const row = { securityId: security.securityId, ticker: listing.ticker || security.ticker || null, name: security.name || null,
      mic: listing.mic || null, currency: listing.currency || null, country: isinCountry || security.logo?.issuerCountry || null,
      eligible: false, reasons: [], metrics: null, asOf: null, price: null, factors: null };
    const title = { security, listing, row, points: null, raw: null, alreadyAdjusted: false, sessions: [], verdict: null };
    titles.push(title);
    const res = await client.getPriceSeries({ region: "EUROPE", securityId: security.securityId }, { range: "MAX" });
    if (!res || res.state !== "AVAILABLE") {
      row.reasons.push({ code: "SERIES_UNAVAILABLE", text: EuropeQuant.REASONS.SERIES_UNAVAILABLE + (res?.reason ? " (" + res.reason + ")" : "") });
      continue;
    }
    const points = res.data.points, raw = rawById.get(security.securityId) || {};
    const last = points.at(-1)[0];
    const sessions = Calendar.sessions(row.mic, shiftDays(last, -420), now.slice(0, 10))
      .filter((x) => Date.parse(x.close) <= nowMs).map((x) => x.date);
    const alreadyAdjusted = !!res.data.splitAdjusted;
    const verdict = EuropeQuant.assess({ points, sessions, fillDates: raw.provenance?.fill?.dates || [],
      corporateActions: raw.corporateActions, alreadyAdjusted });
    Object.assign(title, { points, raw, alreadyAdjusted, sessions, verdict });
    row.metrics = verdict.metrics;
    row.reasons = verdict.reasons;
    row.asOf = last;
    row.price = lastPrice(fx, points, row.currency);
  }
  return { titles, benchmark };
}

/* Letzter veroeffentlichter Schluss in Boersenwaehrung und in Euro ueber den zentralen FX-Layer
   (quant/engines/fx, EZB-Reihen dieser Auslieferung). Ohne verwendbaren Kurs bleibt eur null, mit Grund. */
export function lastPrice(fx, points, currency) {
  const p = Array.isArray(points) && points.length ? points.at(-1) : null;
  if (!p || typeof p[1] !== "number") return null;
  const cur = String(currency || "").toUpperCase();
  const out = { date: p[0], close: p[1], currency: cur || null, eur: null, eurReason: null };
  if (cur === "EUR") { out.eur = p[1]; return out; }
  const c = fx && cur ? fx.regionSeries([p], cur, "EUROPE") : null;
  if (c && c.available && c.points.length === 1 && typeof c.points[0][1] === "number") out.eur = Math.round(c.points[0][1] * 10000) / 10000;
  else out.eurReason = "FX_UNAVAILABLE";
  return out;
}

/**
 * Einen Stand bauen (rein bis auf Lesen). Rueckgabe: das Artefakt-Objekt.
 */
export async function buildEuropeQuant({ root = ROOT_DEFAULT, now = new Date().toISOString() } = {}) {
  const EuropeQuant = require(join(root, "quant/engines/europe-quant.js"));
  const FundamentalDoc = require(join(root, "quant/engines/europe-fundamental-doc.js"));
  const FundamentalInputs = require(join(root, "quant/engines/fundamental-inputs.js"));
  const contract = JSON.parse(readFileSync(join(root, "quant/methodology/quant-v2.json"), "utf8"));
  const { titles, benchmark } = await loadEuropeTitles({ root, now });
  const rows = titles.map((t) => t.row);
  for (const t of titles) {
    if (!t.verdict || !t.verdict.eligible) continue;
    const factorRow = EuropeQuant.factorRow(t.points, t.raw.corporateActions, t.alreadyAdjusted, benchmark.series);
    if (!factorRow) { t.row.reasons.push({ code: "FACTOR_ROW_UNAVAILABLE", text: EuropeQuant.REASONS.FACTOR_ROW_UNAVAILABLE }); continue; }
    t.row.eligible = true;
    t.row._factorRow = factorRow;
  }

  const eligibleRows = rows.filter((r) => r.eligible);
  if (eligibleRows.length < EuropeQuant.RULES.MIN_POPULATION) {
    for (const r of eligibleRows) { r.eligible = false; r.reasons.push({ code: "POPULATION_TOO_SMALL", text: EuropeQuant.REASONS.POPULATION_TOO_SMALL }); }
  } else {
    const ranked = EuropeQuant.rankPopulation(eligibleRows.map((r) => ({ securityId: r.securityId, factorRow: r._factorRow })), contract);
    eligibleRows.forEach((r, i) => { r.factors = compactFactors(ranked[i].factors); });
  }
  const asOf = eligibleRows.length ? eligibleRows.map((r) => r.asOf).sort().at(-1) : null;

  /* Geschaeftszahlen: Stichtag ist der juengste Schluss der bewerteten Titel; eine Zahl zaehlt erst ab ihrem
     angenommenen Veroeffentlichungsdatum (60 Tage nach Quartals-, 120 Tage nach Geschaeftsjahresende). */
  const cutoff = asOf || now.slice(0, 10);
  const fundDir = join(root, "discover/data/europe/fundamentals");
  const records = titles.map((t) => {
    const path = join(fundDir, t.security.securityId + ".json");
    if (!existsSync(path)) return { securityId: t.security.securityId, fundamentals: null, template: null, reportingTemplate: null };
    const file = JSON.parse(readFileSync(path, "utf8"));
    const doc = FundamentalDoc.toConsumerDoc(file, cutoff);
    const computed = doc ? FundamentalInputs.compute(doc, cutoff, null) : null;
    if (computed) { computed.marketCap = null; computed.marketCapReason = "NO_PIT_SHARE_COUNT"; }
    return { securityId: t.security.securityId, fundamentals: computed, template: doc ? FundamentalDoc.templateFor(doc.reportingTemplate) : null,
      reportingTemplate: doc ? doc.reportingTemplate : null };
  });
  const fundamental = EuropeQuant.rankFundamentals(records, contract);
  rows.forEach((r, i) => {
    const rec = records[i], f = rec.fundamentals;
    const fundamentalFactors = compactFactors(fundamental[i]);
    r.factors = Object.assign({}, r.factors || {}, fundamentalFactors);
    r.fundamentals = f ? { asOf: f.fundamentalsAsOf, knownFrom: f.availableAt, years: f.annualYears, template: rec.template,
      reportingTemplate: rec.reportingTemplate } : null;
  });
  const scores = EuropeQuant.quantScores(rows.map((r) => r.factors), contract);
  rows.forEach((r, i) => {
    const s = scores[i];
    r.quantScore = s.state === "AVAILABLE"
      ? { value: s.value, weight: s.weight, count: s.count, place: s.place, of: s.of, position: s.position, band: s.band, bandLabel: s.bandLabel }
      : null;
    r.quantScoreWeight = s.weight;
    r.quantScoreReason = s.state === "AVAILABLE" ? null : s.reason;
    r.quantScoreText = EuropeQuant.scoreText(s);
    delete r._factorRow;
  });

  const reasonCounts = {};
  for (const r of rows) for (const reason of r.reasons) reasonCounts[reason.code] = (reasonCounts[reason.code] || 0) + 1;
  const byMic = {};
  for (const r of rows) { const m = byMic[r.mic] ||= { universe: 0, eligible: 0 }; m.universe++; if (r.eligible) m.eligible++; }
  const factorCounts = Object.fromEntries(EuropeQuant.FACTOR_ORDER.map((f) => [f, rows.filter((r) => r.factors?.[f] && !r.factors[f].state).length]));
  const missingComponents = {};
  for (const r of rows) for (const id of EuropeQuant.FUNDAMENTAL_FACTORS) {
    const f = r.factors[id];
    if (!f || !r.fundamentals) continue;
    for (const [cid, c] of Object.entries(f.components || {})) if (c[1] === null) {
      const key = id + ":" + cid + ":" + (c[2] || "INPUT_NOT_MATERIALIZED");
      missingComponents[key] = (missingComponents[key] || 0) + 1;
    }
  }
  const scored = rows.filter((r) => r.quantScore);
  const scoreBands = {};
  for (const r of scored) scoreBands[r.quantScore.band || "NONE"] = (scoreBands[r.quantScore.band || "NONE"] || 0) + 1;

  return {
    schema: SCHEMA, version: EuropeQuant.VERSION, population: EuropeQuant.POPULATION,
    methodology: { contract: contract.methodologyVersion, factors: EuropeQuant.FACTOR_ORDER, factorWeights: contract.factorWeights,
      normalization: "universe-only (keine Branchenklassifikation fuer Europa)",
      priceBasis: "SPLIT_ADJUSTED_PRICE in Boersenwaehrung", highLowBasis: "CLOSE", rules: EuropeQuant.RULES,
      quantScore: { method: "vu-quant-score-1.0.0", minimumWeight: 0.6 },
      fundamentals: { source: "FISCAL_AI (discover/data/europe/fundamentals, Anzeige-Projektion)", document: FundamentalDoc.VERSION,
        inputs: FundamentalInputs.VERSION, cutoff, lagDays: FundamentalDoc.LAG, assumption: FundamentalDoc.ASSUMPTION_TEXT,
        templates: FundamentalDoc.TEMPLATE_BY_REPORTING, marketCap: "NO_PIT_SHARE_COUNT (die Projektion fuehrt keine ausstehende Aktienzahl)" } },
    benchmark: { id: "DAX", state: benchmark.state, reason: benchmark.reason, proxy: benchmark.proxy ?? null, from: benchmark.from ?? null, to: benchmark.to ?? null },
    asOf,
    counts: { universe: rows.length, eligible: rows.filter((r) => r.eligible).length, withFundamentals: rows.filter((r) => r.fundamentals).length,
      quantScore: scored.length, quantScoreBands: scoreBands, factors: factorCounts, reasons: reasonCounts, missingComponents, byMic },
    rows
  };
}

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  if (i > 0 && process.argv[i + 1]) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith("--" + name + "="));
  return eq ? eq.slice(name.length + 3) : fallback;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const root = resolve(arg("root", ROOT_DEFAULT));
  const out = resolve(arg("out", join(root, "quant/data/product")));
  const artifact = await buildEuropeQuant({ root, now: arg("now", new Date().toISOString()) });
  mkdirSync(out, { recursive: true });
  const target = join(out, FILE);
  const bytes = JSON.stringify(artifact) + "\n";
  const before = existsSync(target) ? readFileSync(target, "utf8") : null;
  if (before !== bytes) writeFileSync(target, bytes);
  const c = artifact.counts;
  console.log(`Quant Europa: ${c.eligible} von ${c.universe} Titeln geeignet; Momentum ${c.factors.momentum}, Risiko ${c.factors.risk}; Geschaeftszahlen ${c.withFundamentals}, Quality ${c.factors.quality}, Growth ${c.factors.growth}, Value ${c.factors.value}, Profitability ${c.factors.profitability}; Quant Score ${c.quantScore} ${JSON.stringify(c.quantScoreBands)}; DAX ${artifact.benchmark.state}${artifact.benchmark.reason ? " (" + artifact.benchmark.reason + ")" : ""}; Gruende ${JSON.stringify(c.reasons)}${before === bytes ? "; unveraendert" : ""}`);
}
