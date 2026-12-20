#!/usr/bin/env node
/* Europaeische Geschaeftszahlen aus Fiscal.ai (ueber Firecrawl Alexandria) - Erzeuger der Datenart
 * europeFundamentals (core/registry/domains.json), Ausgabe discover/data/europe/fundamentals/.
 *
 * Je Titel des Europa-Katalogs (discover/data/europe/catalog.json) holt der Lauf die drei standardisierten
 * Abschluesse (GuV, Bilanz, Kapitalfluss; je 1 Credit), bildet sie mit discover/engines/fiscal-fundamentals.js
 * auf die normierten Kennzahlen der SEC-Pipeline ab und rechnet mit DENSELBEN Bausteinen wie die US-Seiten
 * (discover/engines/fundamentals.js, discover/engines/fundamental-projection.js, discover/engines/unternehmen.js)
 * die Felder der Aktienseite: `fundamentals` (fundamentals-1.2.0), `hook`, `geschaeftszahlen` und die
 * Kennzahlen f_*.
 *
 * LIZENZ (core/rights/fiscal-display.json, Firecrawl Schedule D-1.0.0 fuer Fiscal.ai): Anzeige in der eigenen App
 * erlaubt; NICHT erlaubt sind die Weitergabe der Rohdaten als Datensatz, systematisches Vorhalten ueber den Betrieb
 * der App hinaus und KI-Training. Deshalb: Rohantworten und das normierte Zwischenbundle bleiben im Speicher dieses
 * Prozesses, werden nie geschrieben, nie committet und nie hochgeladen. Geschrieben wird nur die Anzeige-Projektion.
 *
 * Bewertung: Kurs = juengster Marketstack-Schluss (discover/data/europe/series, EUR) zum Abrufzeitpunkt;
 * "im Vergleich" = Median der europaeischen Titel mit Geschaeftszahlen (nicht der US-Markt), siehe index.json
 * valuationContext. Abschluesse in einer anderen Waehrung als der Kurs: keine Kurs-Kennzahlen
 * (REPORTING_CURRENCY_MISMATCH), wie NON_USD_REPORTING bei US-Titeln.
 *
 * Inkrementell: ein Titel wird nur neu geholt, wenn sein naechster Bericht faellig ist (fetch.nextCheck:
 * Quartalsende + 151 Tage, Jahresende + 465 Tage bei Jahresberichtern; danach alle 21 Tage, bis er da ist)
 * und spaetestens nach 100 Tagen. So bleibt der Dauerbetrieb bei rund 500 Credits im Monat (--monthly-cap).
 *
 * Aufruf:
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-fundamentals.mjs --budget=120 --scope=dax
 *   node scripts/firecrawl/europe-fundamentals.mjs --mode=reindex          (ohne Abruf: Index und Bewertungsvergleich neu)
 *   node scripts/firecrawl/europe-fundamentals.mjs --dry-run --scope=indices (nur Plan)
 * Optionen: --out=DIR (Standard discover/data/europe/fundamentals), --root=DIR, --mode=incremental|full|reindex,
 *   --scope=dax|indices|xetr|all, --limit=N, --budget=N, --monthly-cap=N, --today=YYYY-MM-DD, --report=DATEI
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Fiscal = require(join(ROOT, "discover/engines/fiscal-fundamentals.js"));
const Fundamentals = require(join(ROOT, "discover/engines/fundamentals.js"));
const Projection = require(join(ROOT, "discover/engines/fundamental-projection.js"));
const Unternehmen = require(join(ROOT, "discover/engines/unternehmen.js"));
const Contract = require(join(ROOT, "discover/engines/contract.js"));

export const SCHEMA = "vu-europe-fundamentals-1";
export const INDEX_SCHEMA = "vu-europe-fundamentals-index-1";
export const OUT_REL = "discover/data/europe/fundamentals";
export const RIGHTS_REL = "core/rights/fiscal-display.json";
export const KEYS_REL = "scripts/firecrawl/fiscal-company-keys.json";
export const CAPABILITIES = { income: "financials/income-statement", balance: "financials/balance-sheet", cashflow: "financials/cash-flow-statement" };
export const RULES = Object.freeze({ maxAgeDays: 100, retryDays: 21, notFoundRetryDays: 90, monthlyCap: 500, budgetHardCap: 1500 });
/* Reihenfolge des Abrufs: zuerst DAX, dann MDAX, TecDAX, SDAX, uebrige Xetra-Titel, uebrige Boersen. */
const TIER = { DAX: 0, MDAX: 1, TecDAX: 2, SDAX: 3 };
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const readJSON = (f) => JSON.parse(readFileSync(f, "utf8"));
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/* -------------------------------------------------------------- Rechte */
export function checkRights(root) {
  const f = join(root, RIGHTS_REL);
  if (!existsSync(f)) throw new Error("RIGHTS_MISSING: " + RIGHTS_REL);
  const r = readJSON(f);
  const ok = r.schema === "vu-fiscal-display-rights-1" && r.provider === "FISCAL_AI" && r.status === "CONFIRMED_BY_OWNER" &&
    r.display === true && r.rawRedistribution === false && r.permittedUse === "NORMALIZED_PRODUCT_DISPLAY";
  if (!ok) throw new Error("RIGHTS_NOT_CONFIRMED: " + RIGHTS_REL + " erlaubt keine Anzeige-Projektion");
  return r;
}

/* -------------------------------------------------------------- Auswahl */
export function tierOf(sec) {
  const idx = (sec.indexes || []).map((i) => TIER[i.index]).filter((x) => x !== undefined);
  if (idx.length) return Math.min(...idx);
  return ((sec.listings && sec.listings[0] && sec.listings[0].mic) === "XETR") ? 4 : 5;
}
/* Fiscal.ai fuehrt Madrid unter "BME" statt XMAD und Aktiengattungen mit Punkt statt Bindestrich
 * (Probe 20.12.2026, je 1 Credit: BME_SAN, XSTO_ERIC.B, XSTO_VOLV.B, XCSE_NOVO.B gefunden; XMAD_SAN,
 * XMCE_SAN, XSTO_ERIC-B, XSTO_ERICB, XSTO_ERIC_B, XCSE_NOVOB nicht). Einzelfaelle: fiscal-company-keys.json. */
const FISCAL_EXCHANGE = Object.freeze({ XMAD: "BME" });
export function companyKeyOf(sec, overrides) {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, sec.ticker)) return overrides[sec.ticker];
  const mic = sec.listings && sec.listings[0] && sec.listings[0].mic;
  const base = String(sec.ticker || "").split(".")[0].trim().toUpperCase().replace(/-([A-Z])$/, ".$1");
  if (!/^[A-Z]{4}$/.test(String(mic)) || !base) return null;
  return (FISCAL_EXCHANGE[mic] || mic) + "_" + base;
}
function inScope(sec, scope) {
  const t = tierOf(sec);
  if (scope === "dax") return t === 0;
  if (scope === "indices") return t <= 3;
  if (scope === "xetr") return t <= 4;
  return true;
}

/** Was ist faellig? Liefert die Liste in Abrufreihenfolge (Rang, dann am laengsten faellig). */
export function plan({ catalog, existing, notFound, overrides, scope = "dax", mode = "incremental", today, limit = Infinity }) {
  const due = [];
  for (const sec of catalog.securities || []) {
    if (!inScope(sec, scope)) continue;
    const companyKey = companyKeyOf(sec, overrides);
    if (!companyKey) continue;
    const prev = existing.get(sec.securityId);
    const nf = notFound.get(sec.securityId);
    let reason = null, since = "0000-00-00";
    if (mode === "full") reason = "FULL";
    else if (!prev && nf && nf.companyKey === companyKey && nf.lastTried && addDays(nf.lastTried, RULES.notFoundRetryDays) > today) continue;
    else if (!prev) reason = nf ? "NOT_FOUND_RETRY" : "NEW";
    else if (prev.fetch && prev.fetch.companyKey !== companyKey) reason = "KEY_CHANGED";
    else if (!prev.fetch || prev.fetch.mapping !== Fiscal.VERSION) reason = "MAPPING_CHANGED";
    else if (!prev.fetch || !prev.fetch.nextCheck || prev.fetch.nextCheck <= today) { reason = "REPORT_DUE"; since = (prev.fetch && prev.fetch.nextCheck) || since; }
    if (!reason) continue;
    due.push({ securityId: sec.securityId, ticker: sec.ticker, name: sec.name, companyKey, tier: tierOf(sec), reason, since, sec });
  }
  due.sort((a, b) => a.tier - b.tier || a.since.localeCompare(b.since) || a.ticker.localeCompare(b.ticker));
  return due.slice(0, limit);
}

/* -------------------------------------------------------------- Kurs */
export function priceOf(root, securityId) {
  const out = { price: null, range: null };
  const pts = (f) => {
    if (!existsSync(f)) return { points: [], currency: null };
    try { const d = readJSON(f); return { points: (d.points || []).filter((p) => Array.isArray(p) && isNum(p[1]) && p[1] > 0), currency: d.currency || d.quoteUnit || null }; }
    catch { return { points: [], currency: null }; }
  };
  const s = pts(join(root, "discover/data/europe/series", securityId + ".json"));
  const l = pts(join(root, "discover/data/europe/series-long", securityId + ".json"));
  const last = s.points.length ? s.points[s.points.length - 1] : l.points.length ? l.points[l.points.length - 1] : null;
  if (last) out.price = { value: last[1], date: last[0], currency: s.currency || l.currency || "EUR" };
  const range = l.points.length >= 2 ? l.points : s.points;
  if (range.length >= 2) out.range = { start: { date: range[0][0], close: range[0][1] }, end: { date: range[range.length - 1][0], close: range[range.length - 1][1] } };
  return out;
}

/* -------------------------------------------------------------- Projektion */
const FINANZ_TEMPLATES = new Set(["Financials", "Insurance", "Bank", "Banks"]);

/** Aus den drei Abschluessen (nur im Speicher) die Anzeige-Projektion eines Titels. */
export function project({ statements, sec, companyKey, price, today, generatedAt }) {
  const bundle = Fiscal.toConsumerBundle(statements, { name: sec.name, ticker: sec.ticker, securityId: sec.securityId, companyKey, asOf: today, generatedAt });
  const template = (statements.income && statements.income.reportingTemplate) || null;
  const finanz = FINANZ_TEMPLATES.has(template);
  const model = bundle ? Fundamentals.fromBundle(bundle) : null;
  const base = { schema: SCHEMA, securityId: sec.securityId, ticker: sec.ticker, name: sec.name, companyKey, generatedAt, asOf: today,
                 source: { provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", rightsRef: RIGHTS_REL, mapping: Fiscal.VERSION, projection: Projection.VERSION },
                 price: price.price || null };
  const metrics = {}, metricStatus = {};
  for (const key of Contract.METRICS) if (key.indexOf("f_") === 0) { metrics[key] = null; metricStatus[key] = "SOURCE_MISSING"; }
  if (!model || !model.years.length) {
    return Object.assign(base, { fundamentals: { available: false, reason: "SOURCE_MISSING", message: "Für diesen Titel liegen keine Jahreszahlen vor." },
      hook: null, geschaeftszahlen: Unternehmen.leer("SOURCE_MISSING", "Für diesen Titel liegen keine Geschäftszahlen vor."),
      metrics, metricStatus, signals: { fundamentals: false }, fundamentalOmitted: null, fundamentalStale: null, fetch: fetchMeta(bundle, companyKey, today, template) });
  }
  model.source = Fiscal.SOURCE;
  const capabilities = Fundamentals.capabilities(model);
  const priceValue = price.price ? price.price.value : null;
  const priceCurrency = price.price ? price.price.currency : "EUR";
  const opts = { sector: finanz ? "Financials" : null, price: priceValue, priceStatus: priceValue === null ? "SOURCE_MISSING" : "CALCULATED", finanz,
                 avgDollarVolume: null, splits: [], priceCurrency, foreignCheck: false, quelle: "FISCAL_AI" };
  const p = Projection.project(model, opts);
  const signals = { fundamentals: true };
  let hook = null, valuation = { available: false }, geschaeftszahlen, omitted = null, stale = null;
  if (p.stale) {
    stale = p.stale; omitted = p.omitted;
    for (const key of Object.keys(metricStatus)) metricStatus[key] = "STALE_FUNDAMENTALS";
    geschaeftszahlen = Unternehmen.ausConsumerBundle(model, { preis: priceValue, preisStatus: opts.priceStatus, veraltet: stale, finanz, preisWaehrung: priceCurrency, quelle: "FISCAL_AI" });
  } else {
    omitted = p.omitted;
    Object.assign(metrics, p.metrics);
    for (const key of Object.keys(metrics)) metrics[key] = Contract.shippedNumber(metrics[key]);
    for (const key of Object.keys(metrics)) metricStatus[key] = isNum(metrics[key]) ? "CALCULATED" : "SOURCE_MISSING";
    Object.assign(signals, p.signals);
    valuation = p.valuation;
    geschaeftszahlen = p.kompakt;
    hook = Projection.fundamentalHook(model, p.sig);
  }
  const fundamentals = Projection.detail(model, { capabilities, priceRange: price.range, context: null, valuation });
  return Object.assign(base, { fundamentals, hook, geschaeftszahlen, metrics, metricStatus, signals,
    fundamentalOmitted: omitted, fundamentalStale: stale, fetch: fetchMeta(bundle, companyKey, today, template) });
}

function fetchMeta(bundle, companyKey, today, template) {
  const due = Fiscal.nextReportDue(bundle);
  let nextCheck = addDays(today, RULES.maxAgeDays);
  if (due && due > today && due < nextCheck) nextCheck = due;
  if (due && due <= today) nextCheck = addDays(today, RULES.retryDays);
  const c = (bundle && bundle.coverage) || {};
  return { companyKey, fetchedAt: today, mapping: Fiscal.VERSION, reportingTemplate: template, currency: (bundle && bundle.currency) || null,
           latestAnnual: c.latestAnnual ? c.latestAnnual.end : null, latestQuarter: c.latestQuarter ? c.latestQuarter.end : null,
           unitsSeen: bundle && bundle.unitsSeen ? Object.keys(bundle.unitsSeen).sort() : [], nextReportDue: due, nextCheck };
}

/* -------------------------------------------------------------- Index und Bewertungsvergleich */
function serialize(x) { return JSON.stringify(x, (k, v) => Contract.shippedNumber(v)) + "\n"; }

export function loadExisting(out) {
  const map = new Map();
  if (!existsSync(out)) return map;
  for (const f of readdirSync(out)) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    try { const d = readJSON(join(out, f)); if (d && d.schema === SCHEMA && d.securityId) map.set(d.securityId, d); } catch { /* defekt: wird neu geholt */ }
  }
  return map;
}
export function loadIndex(out) {
  const f = join(out, "index.json");
  try { return existsSync(f) ? readJSON(f) : null; } catch { return null; }
}

/* Feste Textbausteine der Engine, die bis 20.12.2026 mit Umschreibungen statt Umlauten ausgeliefert wurden (PR #3083).
   Der Reindex hat keine Rohdaten, um Story und Health neu zu rechnen; er gleicht deshalb nur diese bekannten Bausteine
   in den Textfeldern (text, label, detail) an die aktuelle Engine an. Zahlen und alle anderen Felder bleiben unberuehrt. */
export const ALTE_TEXTBAUSTEINE = [
  ["kaum veraendert (", "kaum verändert ("],
  ["im letzten Geschaeftsjahr negativ.", "im letzten Geschäftsjahr negativ."],
  [" % im Geschaeftsjahr ", " % im Geschäftsjahr "],
  ["(Nettokasse) zum Geschaeftsjahresende ", "(Nettokasse) zum Geschäftsjahresende "],
  ["freien Cashflow im Geschaeftsjahr ", "freien Cashflow im Geschäftsjahr "],
  ["Free Cashflow zu Umsatz ist fuer ", "Free Cashflow zu Umsatz ist für "],
  ["ein Bilanzgeschaeft (Umsatz unter", "ein Bilanzgeschäft (Umsatz unter"],
  ["Juengstes Geschaeftsjahr ", "Jüngstes Geschäftsjahr "],
  ["Margenaenderung ", "Margenänderung "]
];
const TEXTFELDER = new Set(["text", "label", "detail"]);
export function textbausteineAngleichen(node) {
  if (Array.isArray(node)) { node.forEach(textbausteineAngleichen); return node; }
  if (!node || typeof node !== "object") return node;
  for (const k of Object.keys(node)) {
    const x = node[k];
    if (typeof x === "string" && TEXTFELDER.has(k)) {
      let y = k === "label" && x === "Profitabilitaet" ? "Profitabilität" : x;
      for (const [alt, neu] of ALTE_TEXTBAUSTEINE) y = y.split(alt).join(neu);
      if (y !== x) node[k] = y;
    } else if (x && typeof x === "object") textbausteineAngleichen(x);
  }
  return node;
}

/** Bewertung im Vergleich zum Median der europaeischen Titel; Index neu. Schreibt nur geaenderte Dateien. */
export function reindex(out, { today, run = null, notFound = null } = {}) {
  mkdirSync(out, { recursive: true });
  const records = loadExisting(out);
  const prev = loadIndex(out) || {};
  const list = [...records.values()].sort((a, b) => a.securityId.localeCompare(b.securityId));
  const context = Object.assign(Projection.valuationContext(list.map((r) => r.metrics && r.metrics.f_pe), list.map((r) => r.metrics && r.metrics.f_ps)),
    { universe: "EUROPE_FISCAL", note: "Median der europaeischen Titel mit Geschaeftszahlen aus Fiscal.ai (KGV, KUV zwischen 0 und 500)" });
  for (const r of list) {
    const v = r.fundamentals && r.fundamentals.valuation;
    const before = serialize(r);
    textbausteineAngleichen(r);
    if (v) {
      delete v.relative;
      v.context = context;
      Projection.applyRelative(v, context, "EUROPE");
    }
    const after = serialize(r);
    if (after !== before) writeFileSync(join(out, r.securityId + ".json"), after);
  }
  const nf = notFound || prev.notFound || [];
  const months = Object.assign({}, prev.creditsByMonth || {});
  if (run && run.credits) { const m = String(today || run.finishedAt).slice(0, 7); months[m] = (months[m] || 0) + run.credits; }
  const index = {
    schema: INDEX_SCHEMA, generatedAt: run ? run.finishedAt : (prev.generatedAt || null),
    source: { provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", rightsRef: RIGHTS_REL, producer: "scripts/firecrawl/europe-fundamentals.mjs" },
    note: "Anzeige-Projektion je Titel (<securityId>.json: fundamentals, hook, geschaeftszahlen, metrics f_*). Keine Rohdaten des Anbieters.",
    count: list.length,
    valuationContext: context,
    entries: list.map((r) => ({ securityId: r.securityId, ticker: r.ticker, name: r.name, companyKey: r.companyKey,
      available: !!(r.fundamentals && r.fundamentals.available), latestFiscalYear: r.fundamentals ? r.fundamentals.latestFiscalYear || null : null,
      ttmThrough: r.fundamentals ? r.fundamentals.ttmThrough || null : null, hasValuation: !!(r.fundamentals && r.fundamentals.valuation && r.fundamentals.valuation.available),
      fetchedAt: r.fetch ? r.fetch.fetchedAt : null, nextCheck: r.fetch ? r.fetch.nextCheck : null })),
    notFound: nf,
    creditsByMonth: months,
    lastRun: run || prev.lastRun || null
  };
  const text = serialize(index);
  const f = join(out, "index.json");
  if (!existsSync(f) || readFileSync(f, "utf8") !== text) writeFileSync(f, text);
  return index;
}

/* -------------------------------------------------------------- Lauf */
const NOT_FOUND = /not.?found/i;

/**
 * call(capability, options) -> Promise<{ body } | { error: { status, code, message } } | { skipped }>
 * ledger: { used, budget, fatal } - wird von call gefuehrt (scripts/firecrawl/fiscal-sample-test.mjs#callFiscal).
 */
export async function run({ root = ROOT, out, call, ledger, scope = "dax", mode = "incremental", limit = Infinity, today, generatedAt, monthlyCap = RULES.monthlyCap, log = () => {} }) {
  checkRights(root);
  mkdirSync(out, { recursive: true });
  if (mode === "reindex") return { index: reindex(out, { today }), fetched: [], errors: [], skipped: [], planned: [] };
  const catalog = readJSON(join(root, "discover/data/europe/catalog.json"));
  const overrides = existsSync(join(root, KEYS_REL)) ? (readJSON(join(root, KEYS_REL)).keys || {}) : {};
  const prevIndex = loadIndex(out) || {};
  const notFound = new Map((prevIndex.notFound || []).map((x) => [x.securityId, x]));
  const existing = loadExisting(out);
  const todo = plan({ catalog, existing, notFound, overrides, scope, mode, today, limit });
  const spentThisMonth = (prevIndex.creditsByMonth || {})[today.slice(0, 7)] || 0;
  if (isNum(monthlyCap)) ledger.budget = Math.min(ledger.budget, Math.max(0, monthlyCap - spentThisMonth));
  const fetched = [], errors = [], skipped = [];
  for (const item of todo) {
    if (ledger.fatal) break;
    if (ledger.used + 3 > ledger.budget) { skipped.push(item.ticker); continue; }
    const statements = {};
    let failure = null;
    for (const [name, cap] of Object.entries(CAPABILITIES)) {
      const r = await call(cap, { companyKey: item.companyKey, periodType: "annual,quarterly" });
      if (r.skipped) { failure = { code: "BUDGET" }; break; }
      if (r.error) {
        if (name === "income" && NOT_FOUND.test(String(r.error.code) + " " + String(r.error.message))) { failure = { code: "NOT_FOUND" }; break; }
        if (name === "income") { failure = { code: r.error.code || String(r.error.status) }; break; }
        errors.push({ ticker: item.ticker, capability: cap, code: r.error.code || r.error.status });
        continue;
      }
      statements[name] = r.body || null;
    }
    if (failure && failure.code === "NOT_FOUND") {
      notFound.set(item.securityId, { securityId: item.securityId, ticker: item.ticker, companyKey: item.companyKey, lastTried: today });
      errors.push({ ticker: item.ticker, capability: CAPABILITIES.income, code: "NOT_FOUND" });
      log(item.ticker + " " + item.companyKey + ": nicht gefunden");
      continue;
    }
    if (failure) { errors.push({ ticker: item.ticker, capability: CAPABILITIES.income, code: failure.code }); if (failure.code === "BUDGET") skipped.push(item.ticker); continue; }
    notFound.delete(item.securityId);
    const rec = project({ statements, sec: item.sec, companyKey: item.companyKey, price: priceOf(root, item.securityId), today, generatedAt });
    writeFileSync(join(out, item.securityId + ".json"), serialize(rec));
    const v = rec.fundamentals.valuation || {};
    fetched.push({ ticker: item.ticker, reason: item.reason, years: (rec.fundamentals.fiscalYears || []).length, ttmThrough: rec.fundamentals.ttmThrough || null,
                   template: rec.fetch.reportingTemplate, currency: rec.fetch.currency, hook: !!rec.hook, pe: v.pe ? v.pe.value : null,
                   valuationReason: v.marketCapReason || v.peReason || v.reason || null, unitsSeen: rec.fetch.unitsSeen || null });
    log(`${item.ticker} ${item.companyKey}: ${(rec.fundamentals.fiscalYears || []).length} GJ, TTM ${rec.fundamentals.ttmThrough || "-"}, Credits ${ledger.used}`);
  }
  const runInfo = { finishedAt: generatedAt, scope, mode, planned: todo.length, fetched: fetched.length, errors: errors.length, skipped: skipped.length,
                    credits: ledger.used, fatal: ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null };
  const index = reindex(out, { today, run: runInfo, notFound: [...notFound.values()].sort((a, b) => a.securityId.localeCompare(b.securityId)) });
  return { index, fetched, errors, skipped, planned: todo.map((t) => ({ ticker: t.ticker, companyKey: t.companyKey, reason: t.reason, tier: t.tier })) };
}

/* -------------------------------------------------------------- Bericht (ohne Werte des Anbieters) */
export function markdown(res, ledger) {
  const L = ["# Europa-Geschaeftszahlen (Fiscal.ai)", "",
    `Credits: ${ledger.used} von ${ledger.budget}${ledger.fatal ? `, Abbruch ${ledger.fatal.code || ledger.fatal.status}` : ""}. Geplant ${res.planned.length}, geholt ${res.fetched.length}, Fehler ${res.errors.length}, wegen Budget offen ${(res.skipped || []).length}.`, "",
    "| Titel | Anlass | GJ | TTM bis | Vorlage | Waehrung | Hook | Bewertung | Einheiten |", "|---|---|---:|---|---|---|---|---|---|"];
  for (const f of res.fetched) L.push(`| ${f.ticker} | ${f.reason} | ${f.years} | ${f.ttmThrough || "–"} | ${f.template || "–"} | ${f.currency || "–"} | ${f.hook ? "ja" : "–"} | ${f.pe !== null ? "KGV berechnet" : (f.valuationReason || "–")} | ${f.unitsSeen ? f.unitsSeen.join(", ") : "–"} |`);
  if (res.errors.length) { L.push("", "Fehler:", ""); for (const e of res.errors) L.push(`- ${e.ticker} ${e.capability}: ${e.code}`); }
  if (res.index && res.index.valuationContext) L.push("", `Europa-Median: ${res.index.count} Titel, KGV-Basis ${res.index.valuationContext.peCount}.`);
  return L.join("\n") + "\n";
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

/* Firecrawl Hobby: kein 10-Anfragen-Limit des Free-Plans mehr; dokumentiert ist kein festes Alexandria-Limit,
   deshalb konservativ rund eine Anfrage je Sekunde (FISCAL_PAUSE_MS) und bei HTTP 429 eine Pause mit einem Wiederholversuch. */
async function realCall(key, ledger) {
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  return async (cap, options) => {
    let r = await callFiscal(key, cap, options, ledger);
    if (r.error && r.error.status === 429 && !ledger.fatal) { await new Promise((ok) => setTimeout(ok, 30000)); r = await callFiscal(key, cap, options, ledger); }
    return r;
  };
}

async function main() {
  const root = resolve(arg("root", ROOT));
  const out = resolve(arg("out", join(root, OUT_REL)));
  const mode = arg("mode", "incremental");
  const scope = arg("scope", "dax");
  if (!["incremental", "full", "reindex"].includes(mode)) throw new Error("--mode=incremental|full|reindex");
  if (!["dax", "indices", "xetr", "all"].includes(scope)) throw new Error("--scope=dax|indices|xetr|all");
  const budget = Number(arg("budget", "120"));
  if (mode !== "reindex" && !(budget > 0 && budget <= RULES.budgetHardCap)) throw new Error(`--budget zwischen 1 und ${RULES.budgetHardCap}`);
  const limit = arg("limit") ? Number(arg("limit")) : Infinity;
  const today = arg("today", new Date().toISOString().slice(0, 10));
  const generatedAt = new Date().toISOString();
  const monthlyCap = Number(arg("monthly-cap", String(RULES.monthlyCap)));
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 1100) };
  if (process.argv.includes("--dry-run")) {
    checkRights(root);
    const catalog = readJSON(join(root, "discover/data/europe/catalog.json"));
    const prevIndex = loadIndex(out) || {};
    const todo = plan({ catalog, existing: loadExisting(out), notFound: new Map((prevIndex.notFound || []).map((x) => [x.securityId, x])),
      overrides: existsSync(join(root, KEYS_REL)) ? (readJSON(join(root, KEYS_REL)).keys || {}) : {}, scope, mode, today, limit });
    console.log(`Plan: ${todo.length} Titel, hoechstens ${todo.length * 3} Credits (Budget ${budget}).`);
    for (const t of todo) console.log(`  ${t.ticker} ${t.companyKey} ${t.reason}`);
    return;
  }
  let call = async () => ({ error: { code: "NO_KEY" } });
  if (mode !== "reindex") {
    const key = process.env.FIRECRAWL_API_KEY;
    if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
    call = await realCall(key, ledger);
  }
  const res = await run({ root, out, call, ledger, scope, mode, limit, today, generatedAt, monthlyCap, log: (s) => console.log(s) });
  const md = markdown(res, ledger);
  if (arg("report")) writeFileSync(resolve(arg("report")), md);
  console.log(md);
  if (ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
