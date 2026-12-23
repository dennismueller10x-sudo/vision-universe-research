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

     quant/data/product/factor-evidence-v1/*.json.gz und quant/data/sec/consumer
     (nur lesend, seit europe-quant-2.0.0): US-Referenz fuer den US-Massstab
     (loadUsReference, quant/engines/europe-us-scale.js)

   Schreibt genau eine Datei: <out>/europe-quant-v1.json (Standard
   quant/data/product). Keine US-Datei wird geaendert und keine
   geschrieben: der US-Lauf (build-factor-evidence.mjs) bleibt
   unberuehrt. Ohne Uhrzeit im Ergebnis: dieselben Eingaben ergeben
   dieselben Bytes.

   node scripts/quant/build-europe-quant.mjs [--out quant/data/product] [--now ISO] [--root .]
   ========================================================================= */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fxLayer } from "../technical/lib/ti-europe.mjs";

const require = createRequire(import.meta.url);
const ROOT_DEFAULT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA = "vu-europe-quant-1";
export const FILE = "europe-quant-v1.json";

/* Veroeffentlichte Preiswege, die Quant liest: Marketstack-Rohschluss (Splits ueber core/europe-price-adjustment.js)
   und der Fiscal-Schluss mit gebundenem Chart-Nachweis derselben Basis (core/europe-market-data.js prueft die Bindung). */
export const SERIES_BASES = Object.freeze(["RAW_UNADJUSTED", "FISCAL_ADJUSTED_CLOSE"]);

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
export async function loadEuropeTitles({ root = ROOT_DEFAULT, now = new Date().toISOString(), fxRoot = null } = {}) {
  const Core = require(join(root, "core/europe-market-data.js"));
  const SessionProof = require(join(root, "core/europe-session-proof.js"));
  const Calendar = require(join(root, "core/europe-exchange-calendar.js"));
  const EuropeQuant = require(join(root, "quant/engines/europe-quant.js"));
  const AnalysisInput = require(join(root, "core/europe-analysis-input.js"));
  const base = join(root, "discover/data/europe");
  const manifest = JSON.parse(readFileSync(join(base, "manifest.json"), "utf8"));
  let catalog = boundJson(root, manifest.catalog);
  const calendar = boundJson(root, manifest.calendar);
  catalog = SessionProof.refreshCatalog(catalog, calendar, { now });
  const rawById = new Map();
  const client = Core.create({ catalog, rights: manifest.rights, audience: "public", usClient: {}, now,
    loadSeries: async (request) => {
      const binding = manifest.history?.[request.securityId]?.[request.range];
      if (!binding || !SERIES_BASES.includes(request.basis)) throw Error("EUROPE_SERIES_NOT_PUBLISHED");
      const data = boundJson(root, binding);
      rawById.set(request.securityId, data);
      return data;
    } });
  const benchmark = loadBenchmark(root, manifest);
  const fx = fxLayer(fxRoot || root);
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
    /* Fiscal-Schluss (FISCAL_ADJUSTED_CLOSE) ist beim Anbieter schon bereinigt: kein Splitfaktor obendrauf. */
    const alreadyAdjusted = !!res.data.splitAdjusted || res.data.basis === "FISCAL_ADJUSTED_CLOSE";
    /* Kein Handel und bestaetigte Kursbewegungen nach denselben Regeln wie Technical/Elliott (core/europe-analysis-input.js). */
    const verdict = EuropeQuant.assess({ points, sessions, fillDates: raw.provenance?.fill?.dates || [],
      noTradeDates: AnalysisInput.noTradeDates(raw), confirmedMoveDates: AnalysisInput.confirmedMoveDates(raw),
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

/* Rohwerte, die bei fehlendem TTM-Wert aus dem juengsten bekannten Geschaeftsjahr kommen duerfen
   (Steuerung 21.12.2026). Wachstum und Veraenderung nicht: sie messen schon Geschaeftsjahre, und
   revenueGrowthTtmYoy (Quartalsreihe) bliebe sonst nur eine zweite Zaehlung des Jahreswachstums. */
export const FY_FILL = Object.freeze(["roicTtm", "operatingMarginTtm", "grossProfitabilityTtm", "fcfMarginTtm", "roaTtm",
  "fcfYield", "earningsYield", "bookToMarket", "salesYield", "ebitdaYield", "pretaxEarningsYield", "cashFlowYield", "dividendYield",
  "roeTtm", "pretaxRoaTtm", "cashReturnOnAssets", "netMarginTtm", "ocfMarginTtm", "dividendCoverageByOcf"]);

/* Boersenwert = letzter Schluss x verwaesserte durchschnittliche Aktienzahl des juengsten bekannten Geschaeftsjahres,
   in der Berichtswaehrung der Geschaeftszahlen. Umrechnung ueber den zentralen FX-Layer (beide Waehrungen ueber Euro,
   Kurs des Schlusstages). Ausnahme: Berichtswaehrung USD bei einer Notierung in anderer Waehrung (20-F-Berichterstatter wie
   BP) - die gemeldete Aktienzahl kann dort in ADS-Einheiten stehen (BP: 2,65 Mrd. statt rund 16 Mrd. Stammaktien), ein
   Verhaeltnis ist nicht belegt. Dann kein Boersenwert (REPORTING_CURRENCY_MISMATCH), Bewertung bleibt mit Grund leer. */
export function marketCapFor(fx, price, shares, reportingCurrency) {
  const none = (reason) => ({ value: null, reason });
  if (!shares || !(shares.value > 0)) return none("NO_SHARE_COUNT");
  if (!price || typeof price.close !== "number" || !(price.close > 0)) return none("NO_PRICE");
  const rep = String(reportingCurrency || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(rep)) return none("NO_REPORTING_CURRENCY");
  const listing = String(price.currency || "").toUpperCase();
  if (rep === "USD" && listing !== "USD") return none("REPORTING_CURRENCY_MISMATCH");
  let close = null;
  if (listing === rep) close = price.close;
  else if (listing === "GBX" && rep === "GBP") close = price.close / 100;
  else {
    const eur = (value, cur) => {
      if (cur === "EUR") return value;
      const c = fx ? fx.regionSeries([[price.date, value]], cur, "EUROPE") : null;
      return c && c.available && c.points.length === 1 && Number.isFinite(c.points[0][1]) ? c.points[0][1] : null;
    };
    const closeEur = eur(price.close, listing), oneRepEur = eur(1, rep);
    if (Number.isFinite(closeEur) && Number.isFinite(oneRepEur) && oneRepEur > 0) close = closeEur / oneRepEur;
  }
  if (!Number.isFinite(close)) return none("FX_UNAVAILABLE");
  return { value: close * shares.value, reason: null, currency: rep, priceDate: price.date, shares: shares.value, sharesFy: shares.fy,
    sharesEnd: shares.end, sharesBasis: shares.basis };
}

/* ESEF-Jahreswerte (discover/data/europe-esef/quant-inputs.json, scripts/official-filings/esef-quant-inputs.mjs):
   Map securityId -> Titel. Ohne Datei oder mit fremdem Schema leer. */
export const ESEF_FILE = "discover/data/europe-esef/quant-inputs.json";
export function loadEsef(root) {
  const path = join(root, ESEF_FILE);
  if (!existsSync(path)) return new Map();
  const doc = JSON.parse(readFileSync(path, "utf8"));
  if (!doc || doc.schema !== "vu-europe-esef-quant-1" || !Array.isArray(doc.securities)) return new Map();
  return new Map(doc.securities.filter((t) => t && t.securityId && Array.isArray(t.years) && t.years.length).map((t) => [t.securityId, t]));
}

/* Herkunft je ergaenztem Wert fuer die Seite: Quelle ESEF, Geschaeftsjahr, Kennzahl, Paket (Hash-Anfang), bekannt ab. */
export function esefProvenance(added, role) {
  if (!added || !added.length) return null;
  const years = {};
  for (const a of added) (years[a.end] ||= { fiscalYearEnd: a.end, knownFrom: a.knownFrom, package: String(a.sha256 || "").slice(0, 12), metrics: [] }).metrics.push(a.metric);
  return { source: "ESEF", role, values: added.length,
    years: Object.values(years).sort((a, b) => a.fiscalYearEnd.localeCompare(b.fiscalYearEnd)).map((y) => ({ ...y, metrics: y.metrics.sort() })) };
}

/* US-Referenz fuer den US-Massstab (quant/engines/europe-us-scale.js), nur lesend aus factor-evidence-v1. Je Schluessel die
   Rohwerte der rangierbaren US-Titel genau in der US-Grundgesamtheit dieser Komponente (build-factor-evidence.mjs):
     <faktor>:<komponente> fuer Kurs- (Momentum, Risiko) und Wachstumskomponenten: alle rangierbaren Titel;
       fuer die uebrigen allgemeinen Komponenten nur Titel ohne Branchenvorlage;
     INDUSTRY:<faktor>:<komponente>: alle rangierbaren Titel im Branchentor (Banken, Versicherer, REITs), auch fuer
       Komponenten, die ihre eigene Vorlage nicht fuehrt (US-Kohorte INDUSTRY). Fuehrt die eigene Vorlage die Komponente
       nicht, dieselbe compute() auf dem Konsumdokument (quant/data/sec/consumer/CIK<cik>.json) mit Stichtag und
       Boersenwert des US-Datensatzes.
   Dazu je Titel der SIC-Bereich (peer.division) und die US-Verteilungen der Faktorwerte und des Quant Score.
   Jede securityId einmal. Rueckgabe {records, factorScores, weighted, asOf, titles, templateTitles, recomputed}. */
/* SIC-Klassifikation Europa: Map securityId -> {sic4, sicDivision} oder null ohne Datei. */
export function loadClassification(root) {
  const path = join(root, "discover/data/europe/classification.json");
  if (!existsSync(path)) return null;
  const doc = JSON.parse(readFileSync(path, "utf8"));
  if (!doc || doc.schema !== "vu-europe-classification-1" || !doc.securities) return null;
  return new Map(Object.entries(doc.securities).map(([id, c]) => [id, { sic4: c.sic4 ?? null, sicDivision: c.sicDivision ?? null }]));
}

export function loadUsReference(root, contract, { FundamentalInputs = require(join(root, "quant/engines/fundamental-inputs.js")) } = {}) {
  const dir = join(root, "quant/data/product/factor-evidence-v1");
  const out = { records: [], factorScores: {}, weighted: [], asOf: null, titles: 0, templateTitles: {}, recomputed: 0 };
  if (!existsSync(dir)) return out;
  const templateKeys = new Set();
  for (const section of Object.values(contract.industryTemplates || {})) {
    if (!section || !section.factors) continue;
    for (const [factorId, spec] of Object.entries(section.factors)) for (const c of spec.components) templateKeys.add(factorId + ":" + c.id);
  }
  const fin = (v) => typeof v === "number" && Number.isFinite(v);
  const seen = new Set();
  for (const f of readdirSync(dir).filter((x) => /^[A-Z0-9_]{1,3}\.json\.gz$/.test(x)).sort()) {
    const shard = JSON.parse(gunzipSync(readFileSync(join(dir, f))).toString("utf8"));
    if (shard.asOf && (!out.asOf || shard.asOf > out.asOf)) out.asOf = shard.asOf;
    for (const rec of Object.values(shard.securities || {})) {
      if (!rec || !rec.factors || seen.has(rec.securityId)) continue;
      if (!Object.values(rec.factors).some((x) => x && x.state !== "NOT_APPLICABLE")) continue;
      seen.add(rec.securityId);
      out.titles++;
      for (const [factorId, factor] of Object.entries(rec.factors)) {
        if (factor && factor.state === "AVAILABLE" && fin(factor.score)) (out.factorScores[factorId] ||= []).push(factor.score);
      }
      if (rec.weighted && rec.weighted.state === "AVAILABLE" && fin(rec.weighted.value)) out.weighted.push(rec.weighted.value);
      const tpl = rec.template && rec.template.id;
      const values = {};
      const own = new Map();
      for (const [factorId, factor] of Object.entries(rec.factors)) for (const c of factor.components || []) own.set(factorId + ":" + c.id, c);
      for (const [factorId, factor] of Object.entries(rec.factors)) {
        /* Qualitaet, Bewertung, Profitabilitaet eines Vorlagentitels rechnen in der Kohorte INDUSTRY (unten). */
        if (tpl && ["quality", "value", "profitability"].includes(factorId)) continue;
        for (const c of factor.components || []) if (c.state === "AVAILABLE" && fin(c.raw)) values[factorId + ":" + c.id] = c.raw;
      }
      /* Ohne Geschaeftszahlen im US-Lauf (Qualitaet NOT_APPLICABLE) steht der Titel in keiner Fundamental-Grundgesamtheit. */
      if (tpl && rec.factors.quality && rec.factors.quality.state !== "NOT_APPLICABLE") {
        out.templateTitles[tpl] = (out.templateTitles[tpl] || 0) + 1;
        let computed;
        for (const key of templateKeys) {
          const c = own.get(key);
          if (c) { if (c.state === "AVAILABLE" && fin(c.raw)) values["INDUSTRY:" + key] = c.raw; continue; }
          if (computed === undefined) {
            const path = join(root, "quant/data/sec/consumer", "CIK" + rec.cik + ".json");
            computed = rec.cik && rec.dataCutoff && existsSync(path)
              ? FundamentalInputs.compute(JSON.parse(readFileSync(path, "utf8")), rec.dataCutoff, fin(rec.marketCap) ? rec.marketCap : null) : null;
          }
          const v = computed && computed.raws ? computed.raws[key.split(":")[1]] : null;
          if (fin(v)) { values["INDUSTRY:" + key] = Math.round(v * 1e6) / 1e6; out.recomputed++; }
        }
      }
      out.records.push({ division: rec.peer && rec.peer.division ? rec.peer.division : null,
        industry: rec.peer && fin(rec.peer.industry) ? rec.peer.industry : null, values });
    }
  }
  for (const k of Object.keys(out.factorScores)) out.factorScores[k].sort((a, b) => a - b);
  out.weighted.sort((a, b) => a - b);
  return out;
}

/**
 * Einen Stand bauen (rein bis auf Lesen). Rueckgabe: das Artefakt-Objekt.
 */
export async function buildEuropeQuant({ root = ROOT_DEFAULT, now = new Date().toISOString(), fxRoot = null } = {}) {
  const EuropeQuant = require(join(root, "quant/engines/europe-quant.js"));
  const UsScale = require(join(root, "quant/engines/europe-us-scale.js"));
  const FundamentalDoc = require(join(root, "quant/engines/europe-fundamental-doc.js"));
  const FundamentalInputs = require(join(root, "quant/engines/fundamental-inputs.js"));
  const contract = JSON.parse(readFileSync(join(root, "quant/methodology/quant-v2.json"), "utf8"));
  const { titles, benchmark } = await loadEuropeTitles({ root, now, fxRoot });
  const fx = fxLayer(fxRoot || root);
  const rows = titles.map((t) => t.row);
  for (const t of titles) {
    if (!t.verdict || !t.verdict.eligible) continue;
    const factorRow = EuropeQuant.factorRow(t.points, t.raw.corporateActions, t.alreadyAdjusted, benchmark.series);
    if (!factorRow) { t.row.reasons.push({ code: "FACTOR_ROW_UNAVAILABLE", text: EuropeQuant.REASONS.FACTOR_ROW_UNAVAILABLE }); continue; }
    t.row.eligible = true;
    t.row._factorRow = factorRow;
  }

  const eligibleRows = rows.filter((r) => r.eligible);
  const asOf = eligibleRows.length ? eligibleRows.map((r) => r.asOf).sort().at(-1) : null;

  /* Geschaeftszahlen: Stichtag ist der juengste Schluss der bewerteten Titel; eine Zahl zaehlt erst ab ihrem
     angenommenen Veroeffentlichungsdatum (60 Tage nach Quartals-, 120 Tage nach Geschaeftsjahresende). */
  const cutoff = asOf || now.slice(0, 10);
  /* SIC-Klassifikation der europaeischen Titel (discover/data/europe/classification.json, gleiche SIC-Logik wie die
     US-Aktien): Branchenvorlage und Branchenstufe wie bei einer neu aufgenommenen US-Aktie. Ohne Datei hilfsweise die
     Fiscal-Vorlage (FundamentalDoc.templateFor, UsScale.divisionFor). */
  const classification = loadClassification(root);
  const fundDir = join(root, "discover/data/europe/fundamentals");
  /* Amtliche ESEF-Jahreswerte ergaenzen fehlende Kennzahlen (Fiscal hat Vorrang), Herkunft je Wert (loadEsef). */
  const esef = loadEsef(root);
  const records = titles.map((t) => {
    const path = join(fundDir, t.security.securityId + ".json");
    const file = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
    const supplement = FundamentalDoc.supplementWithEsef(file ? FundamentalDoc.toConsumerDoc(file, cutoff) : null, esef.get(t.security.securityId));
    const doc = supplement.doc;
    if (!doc) return { securityId: t.security.securityId, fundamentals: null, template: null, reportingTemplate: null };
    const cap = marketCapFor(fx, t.row.price, FundamentalDoc.sharesAt(doc, cutoff), doc.currency);
    const computed = FundamentalInputs.compute(doc, cutoff, cap.value);
    let fyBasis = null;
    if (computed) {
      computed.marketCap = cap.value; computed.marketCapReason = cap.reason; computed.marketCapInfo = cap;
      /* Geschaeftsjahr statt letzte zwoelf Monate: nur Rohwerte, die auf TTM-Basis fehlen, mit denselben Formeln. */
      const fyDoc = FundamentalDoc.toFiscalYearDoc(doc, cutoff);
      const fy = fyDoc ? FundamentalInputs.compute(fyDoc, cutoff, cap.value) : null;
      if (fy) {
        const filled = Object.keys(fy.raws).filter((k) => FY_FILL.includes(k) && Number.isFinite(fy.raws[k]) && !Number.isFinite(computed.raws[k])).sort();
        for (const k of filled) computed.raws[k] = fy.raws[k];
        if (filled.length) fyBasis = { fiscalYearEnd: fyDoc.fiscalYearEnd, components: filled };
      }
    }
    return { securityId: t.security.securityId, fundamentals: computed, fyBasis, template: FundamentalDoc.templateFor(doc.reportingTemplate),
      reportingTemplate: doc.reportingTemplate, esef: esefProvenance(supplement.added, file ? "SUPPLEMENT" : "ONLY_SOURCE") };
  });
  for (const rec of records) {
    const cls = classification ? classification.get(rec.securityId) : null;
    rec.industry = cls && Number.isFinite(Number(cls.sic4)) ? Number(cls.sic4) : null;
    rec.division = cls ? cls.sicDivision || null : UsScale.divisionFor(rec.reportingTemplate);
    if (classification) rec.template = rec.fundamentals ? UsScale.templateForSic(rec.industry) : null;
  }
  /* US-Massstab (Owner 21.12.2026): jede Komponente in der US-Verteilung derselben Komponente, SIC-Bereich aus der
     Fiscal-Vorlage (UsScale.DIVISION_BY_TEMPLATE). Ohne US-Referenz (nur in Tests ohne US-Daten) wie bisher innerhalb Europas. */
  const us = loadUsReference(root, contract);
  const usScale = us.titles ? { reference: UsScale.buildReference(us.records, { noWinsor: EuropeQuant.NO_WINSOR,
    minimumUniverse: contract.normalization.peerFallback.at(-1).minimumValidIssuers,
    minimumSector: contract.normalization.peerFallback.find((e) => e.level === "sector").minimumValidIssuers,
    minimumIndustry: contract.normalization.peerFallback.find((e) => e.level === "industry").minimumValidIssuers }),
    factorScores: us.factorScores, weighted: us.weighted } : null;
  const peerById = new Map(records.map((rec) => [rec.securityId, rec]));
  if (!usScale && eligibleRows.length < EuropeQuant.RULES.MIN_POPULATION) {
    for (const r of eligibleRows) { r.eligible = false; r.reasons.push({ code: "POPULATION_TOO_SMALL", text: EuropeQuant.REASONS.POPULATION_TOO_SMALL }); }
  } else {
    const ranked = EuropeQuant.rankPopulation(eligibleRows.map((r) => ({ securityId: r.securityId, factorRow: r._factorRow,
      division: peerById.get(r.securityId).division || null, industry: peerById.get(r.securityId).industry ?? null })), contract, { usScale });
    eligibleRows.forEach((r, i) => { r.factors = compactFactors(ranked[i].factors); });
  }
  const fundamental = EuropeQuant.rankFundamentals(records, contract, { usScale });
  rows.forEach((r, i) => {
    const rec = records[i], f = rec.fundamentals;
    const fundamentalFactors = compactFactors(fundamental[i]);
    r.factors = Object.assign({}, r.factors || {}, fundamentalFactors);
    r.fundamentals = f ? { asOf: f.fundamentalsAsOf, knownFrom: f.availableAt, years: f.annualYears, template: rec.template,
      reportingTemplate: rec.reportingTemplate, division: rec.division || null, sic4: rec.industry ?? null, fiscalYearBasis: rec.fyBasis,
      marketCap: f.marketCapInfo && f.marketCapInfo.value ? { value: Math.round(f.marketCapInfo.value), currency: f.marketCapInfo.currency,
        shares: f.marketCapInfo.shares, sharesFy: f.marketCapInfo.sharesFy, sharesEnd: f.marketCapInfo.sharesEnd, sharesBasis: f.marketCapInfo.sharesBasis } : null,
      marketCapReason: f.marketCapReason || null, ...(rec.esef ? { esef: rec.esef } : {}) } : null;
  });
  const scores = EuropeQuant.quantScores(rows.map((r) => r.factors), contract, { usScale });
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
      scale: usScale ? "US" : "EUROPE",
      normalization: usScale ? {
        id: UsScale.VERSION, label: "Eingestuft im Vergleich zu US-Aktien derselben Branche",
        rule: "Jede Komponente in der US-Verteilung derselben Komponente (US-Winsorgrenzen 2/98, Mittelrang als waere der Titel der US-Grundgesamtheit hinzugefuegt); Branchenstufe wie in den USA (SIC-4 ab 20, SIC-Bereich ab 40 US-Titeln, 70 % Gruppe, 30 % Universum), sonst Universum; Branchenvorlagen nach SIC wie in den USA, in der US-Kohorte INDUSTRY; Faktor- und Quant-Score-Position in der US-Verteilung; Platz X von N unter den europaeischen Titeln",
        source: "quant/data/product/factor-evidence-v1 (nur lesend; Rohwerte; Vorlagenkomponenten, die die eigene Vorlage eines US-Titels nicht fuehrt: compute() auf quant/data/sec/consumer mit Stichtag und Boersenwert des US-Datensatzes)",
        classification: classification ? { source: "discover/data/europe/classification.json", titles: classification.size,
          templates: records.reduce((a, r) => { if (r.template) a[r.template] = (a[r.template] || 0) + 1; return a; }, {}) }
          : { source: "Fiscal-Vorlage (keine Klassifikationsdatei)", divisionByTemplate: UsScale.DIVISION_BY_TEMPLATE },
        peerLevels: "SIC-4-Branche ab 20 US-Titeln, sonst SIC-Bereich ab 40, sonst Universum (wie USA)",
        usAsOf: us.asOf, europeAsOf: asOf, usTitles: us.titles, usTemplateTitles: us.templateTitles, usRecomputedValues: us.recomputed,
        usFactorScores: Object.fromEntries(Object.entries(us.factorScores).map(([k, v]) => [k, v.length]).sort()), usQuantScores: us.weighted.length,
        referenceSizes: Object.fromEntries(Object.entries(usScale.reference.keys).map(([k, v]) => [k, [v.sorted.length, Object.fromEntries(Object.entries(v.divisions).map(([d, g]) => [d, g.sorted.length]))]])),
        beta: "Europa gegen den DAX, USA gegen den US-Vergleichsindex" }
        : "universe-only (keine US-Referenz)",
      priceBasis: "SPLIT_ADJUSTED_PRICE in Boersenwaehrung", highLowBasis: "CLOSE", rules: EuropeQuant.RULES,
      quantScore: { method: "vu-quant-score-1.0.0", minimumWeight: 0.6 },
      fundamentals: { source: "FISCAL_AI (discover/data/europe/fundamentals, Anzeige-Projektion)", document: FundamentalDoc.VERSION,
        inputs: FundamentalInputs.VERSION, cutoff, lagDays: FundamentalDoc.LAG, assumption: FundamentalDoc.ASSUMPTION_TEXT,
        templates: FundamentalDoc.TEMPLATE_BY_REPORTING,
        marketCap: "letzter Schluss x verwaesserte durchschnittliche Aktienzahl des juengsten bekannten Geschaeftsjahres (US: ausstehende Aktien), Berichtswaehrung ueber den FX-Layer",
        fiscalYearFallback: { label: "Geschäftsjahr statt letzte zwölf Monate", components: FY_FILL, filedMinDays: FundamentalDoc.FILED_MIN_DAYS },
        revenueGrowthTtmYoy: "leer: keine Quartalsreihe; kein Ersatz durch Jahreswachstum (das messen revenueCagr3y und revenueGrowthAcceleration schon)",
        esef: { source: ESEF_FILE, producer: "europe-fundamentals.yml, Job esef (esef-quant-inputs)", titles: records.filter((r) => r.esef).length,
          rule: "Amtliche ESEF-Jahresberichte ergaenzen nur fehlende Jahreswerte (Fiscal.ai hat Vorrang; ohne Fiscal traegt ESEF allein); gleiche Berichtswaehrung; bekannt ab Veroeffentlichung, sonst Geschaeftsjahresende + 120 Tage; Herkunft je Wert in fundamentals.esef" } } },
    benchmark: { id: "DAX", state: benchmark.state, reason: benchmark.reason, proxy: benchmark.proxy ?? null, from: benchmark.from ?? null, to: benchmark.to ?? null },
    asOf,
    counts: { universe: rows.length, eligible: rows.filter((r) => r.eligible).length, withFundamentals: rows.filter((r) => r.fundamentals).length,
      quantScore: scored.length, quantScoreBands: scoreBands,
      marketCap: rows.filter((r) => r.fundamentals && r.fundamentals.marketCap).length,
      marketCapReasons: rows.reduce((a, r) => { const k = r.fundamentals && r.fundamentals.marketCapReason; if (k) a[k] = (a[k] || 0) + 1; return a; }, {}),
      fiscalYearBasis: rows.filter((r) => r.fundamentals && r.fundamentals.fiscalYearBasis).length, factors: factorCounts, reasons: reasonCounts, missingComponents, byMic },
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
  const fxRoot = arg("fx-root", null);
  const artifact = await buildEuropeQuant({ root, now: arg("now", new Date().toISOString()), fxRoot: fxRoot ? resolve(fxRoot) : null });
  mkdirSync(out, { recursive: true });
  const target = join(out, FILE);
  const bytes = JSON.stringify(artifact) + "\n";
  const before = existsSync(target) ? readFileSync(target, "utf8") : null;
  if (before !== bytes) writeFileSync(target, bytes);
  const c = artifact.counts;
  console.log(`Quant Europa: ${c.eligible} von ${c.universe} Titeln geeignet; Momentum ${c.factors.momentum}, Risiko ${c.factors.risk}; Geschaeftszahlen ${c.withFundamentals}, Quality ${c.factors.quality}, Growth ${c.factors.growth}, Value ${c.factors.value}, Profitability ${c.factors.profitability}; Boersenwert ${c.marketCap}, Geschaeftsjahr-Basis ${c.fiscalYearBasis}; Quant Score ${c.quantScore} ${JSON.stringify(c.quantScoreBands)}; DAX ${artifact.benchmark.state}${artifact.benchmark.reason ? " (" + artifact.benchmark.reason + ")" : ""}; Gruende ${JSON.stringify(c.reasons)}${before === bytes ? "; unveraendert" : ""}`);
}
