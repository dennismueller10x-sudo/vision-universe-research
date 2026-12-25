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
 * valuationContext. Kurs in der Waehrung (GBX -> GBP). Abschluesse in einer anderen Waehrung als der Kurs: Boersenwert
 * in der Kurswaehrung, Kennzahlen mit dem EZB-Kurs des Bewertungstags (quant/data/market/fx/ecb), ohne ihn zurueckgehalten
 * (REPORTING_CURRENCY_MISMATCH).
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
import { applyOfficial, loadOfficial, undo as undoOfficial } from "./europe-official.mjs";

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
export const RULES = Object.freeze({ maxAgeDays: 100, retryDays: 21, notFoundRetryDays: 90, monthlyCap: 500, budgetHardCap: 1500, priceMaxAgeDays: 21 });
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

/* Abbildungen, deren Projektionen nur bei Verdacht sofort neu geholt werden (sonst mit dem naechsten faelligen Bericht):
   1.1.0 -> 1.2.0 aendert nur den Nettogewinn bei aufgegebenen Geschaeftsbereichen (Fiscal.netIncomeSuspect).
   1.2.0 -> 1.3.0 zieht ihn nicht mehr doppelt ab (Fiscal.doubleDeductionSuspect). */
const SOFT_MAPPINGS = new Map([["fiscal-fundamentals-1.1.0", Fiscal.netIncomeSuspect], ["fiscal-fundamentals-1.2.0", Fiscal.doubleDeductionSuspect]]);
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
    else if (!prev.fetch || (prev.fetch.mapping !== Fiscal.VERSION && (!SOFT_MAPPINGS.has(prev.fetch.mapping) ||
             SOFT_MAPPINGS.get(prev.fetch.mapping)(prev.fundamentals && prev.fundamentals.latest)))) reason = "MAPPING_CHANGED";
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

/* -------------------------------------------------------------- Waehrung des Kurses, Wechselkurs */
const Plausibility = require(join(ROOT, "core/europe-plausibility.js"));
const Registry = require(join(ROOT, "quant/engines/fx/currency-registry.js"));
const FxRates = require(join(ROOT, "quant/engines/fx/fx-rates.js"));
const FxProviders = require(join(ROOT, "quant/engines/fx/fx-provider-registry.js"));
export const FX_DIR_REL = "quant/data/market/fx/ecb";

/** Kurs in der Waehrung statt in der Notierungseinheit: London notiert in Pence (GBX), Abschluesse stehen in Pfund (GBP).
 *  Ohne diese Umrechnung galt jeder Londoner Titel als "Berichtswaehrung ungleich Kurswaehrung" (54 Titel ohne Boersenwert). */
export function priceInCurrency(price) {
  if (!price || !isNum(price.value)) return { value: null, currency: (price && price.currency) || "EUR" };
  const u = Registry.quoteUnit(price.currency || "EUR");
  if (!u) return { value: price.value, currency: price.currency || "EUR" };
  return { value: price.value / u.divisor, currency: u.currency };
}

/** EZB-Referenzkurse (Erzeuger scripts/market/build-fx-history-ecb.mjs, Datenart fxReference) als Store; fehlt die Ablage: null. */
export function loadFxStore(root) {
  const dir = join(root, FX_DIR_REL);
  if (!existsSync(dir)) return null;
  const store = FxRates.createStore();
  let n = 0;
  for (const f of readdirSync(dir)) {
    if (!/^EUR[A-Z]{3}\.json$/.test(f)) continue;
    try {
      const d = readJSON(join(dir, f));
      if (d && d.base === "EUR" && Array.isArray(d.points) && d.points.length) { store.ingest("EUR", d.quote, d.points, FxProviders.ingestMeta("ecb", { frequency: "DAILY" })); n++; }
    } catch { /* defekte Reihe: dieses Paar fehlt */ }
  }
  return n ? store : null;
}

/** Ein belegter Kurs from -> to am Tag date (EZB, ueber EUR trianguliert) oder null. Kein Raten, kein alter Kurs ueber zehn Tage. */
export function fxFor(store, from, to, date) {
  if (!store || !from || !to || from === to || !date) return null;
  const q = store.rateAt(from, to, date);
  if (!q || q.available !== true || !isNum(q.rate) || q.rate <= 0) return null;
  return { from, to, rate: q.rate, date: q.asOf || date, source: "ecb" };
}

/** Berichtswaehrung einer Projektion (units der Datei). */
function reportingCurrencyOf(units) {
  const u = units || {};
  const c = [u.revenue, u.net_income, u.stockholders_equity, u.total_assets].find((x) => typeof x === "string" && x !== "shares");
  return c ? String(c).split("/")[0] : null;
}

/** Geschaeftszahlen-Kompakt an eine mit Wechselkurs berechnete Bewertung angleichen: dasselbe KGV, ein Wert. */
function kompaktAngleichen(g, valuation) {
  if (!g || !valuation || !valuation.pe || g.kgvStatus === "CALCULATED") return g;
  if (g.kgvStatus !== "REPORTING_CURRENCY_MISMATCH") return g;
  g.kgv = Math.round(valuation.pe.value * 100) / 100;
  g.kgvStatus = "CALCULATED";
  if (valuation.fx) g.kgvFx = valuation.fx;
  return g;
}

/* -------------------------------------------------------------- Projektion */
const FINANZ_TEMPLATES = new Set(["Financials", "Insurance", "Bank", "Banks"]);

/** Aus den drei Abschluessen (nur im Speicher) die Anzeige-Projektion eines Titels. */
export function project({ statements, sec, companyKey, price, today, generatedAt, fxStore = null }) {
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
  /* Kurs in der Waehrung (GBX -> GBP); die Datei behaelt den Schluss in der Notierungseinheit (price), die Bewertung
     rechnet in der Waehrung. Berichtet der Titel in einer anderen Waehrung (AstraZeneca USD, Kurs GBP), kommt der
     EZB-Kurs des Bewertungstags dazu; ohne ihn nur der Boersenwert. */
  const pc = priceInCurrency(price.price);
  const priceValue = pc.value;
  const priceCurrency = pc.currency;
  const berichtet = reportingCurrencyOf(bundle && bundle.units);
  const fx = berichtet && berichtet !== priceCurrency ? fxFor(fxStore, berichtet, priceCurrency, price.price && price.price.date) : null;
  const opts = { sector: finanz ? "Financials" : null, price: priceValue, priceStatus: priceValue === null ? "SOURCE_MISSING" : "CALCULATED", finanz,
                 avgDollarVolume: null, splits: [], priceCurrency, priceDate: (price.price && price.price.date) || null, foreignCheck: false, quelle: "FISCAL_AI", fx };
  const p = Projection.project(model, opts);
  const signals = { fundamentals: true };
  let hook = null, valuation = { available: false }, geschaeftszahlen, omitted = null, stale = null;
  if (p.stale) {
    stale = p.stale; omitted = p.omitted;
    for (const key of Object.keys(metricStatus)) metricStatus[key] = "STALE_FUNDAMENTALS";
    geschaeftszahlen = Unternehmen.ausConsumerBundle(model, { preis: priceValue, preisStatus: opts.priceStatus, veraltet: stale, finanz, preisWaehrung: priceCurrency, preisDatum: price.price && price.price.date, quelle: "FISCAL_AI" });
  } else {
    omitted = p.omitted;
    Object.assign(metrics, p.metrics);
    for (const key of Object.keys(metrics)) metrics[key] = Contract.shippedNumber(metrics[key]);
    for (const key of Object.keys(metrics)) metricStatus[key] = isNum(metrics[key]) ? "CALCULATED" : "SOURCE_MISSING";
    Object.assign(signals, p.signals);
    valuation = p.valuation;
    geschaeftszahlen = kompaktAngleichen(p.kompakt, valuation);
    hook = Projection.fundamentalHook(model, p.sig);
  }
  const fundamentals = Projection.detail(model, { capabilities, priceRange: price.range, context: null, valuation });
  const p1 = Object.assign(base, { fundamentals, hook, geschaeftszahlen, metrics, metricStatus, signals,
    fundamentalOmitted: omitted, fundamentalStale: stale, fetch: fetchMeta(bundle, companyKey, today, template) });
  Plausibility.apply(p1);
  return p1;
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

/* BEWERTUNG OHNE ROHDATEN NACHZIEHEN (20.12.2026). Bis dahin galt jeder Titel, dessen Kurswaehrung nicht der
   Berichtswaehrung glich, als nicht bewertbar - auch London (Kurs in Pence, Bericht in Pfund) und Heimatnotierungen mit
   Bericht in Dollar (AstraZeneca, HSBC). Der Reindex hat keine Abschluesse, aber die Datei traegt, was die Bewertung
   braucht: Aktienzahlen und Free Cashflow im Block latest, Umsatz, Gewinn je Aktie und Basis im Kompaktblock. Daraus
   rechnet dieselbe Funktion wie beim Abruf (Projection.valuationOf) neu - nur fuer diese Titel; alle anderen bekommen nur
   die Waehrung an den Boersenwert geschrieben. */
function miniModel(f) {
  const l = f.latest || {}, a = l.annual || {}, t = l.ttm || {};
  const fy = l.fiscalYear || f.latestFiscalYear || null;
  const row = (x) => (x && isNum(x.v) ? { fy, end: x.end, v: x.v, filed: x.filed || null } : null);
  const list = (x) => (row(x) ? [row(x)] : []);
  const qShares = t.shares_outstanding && t.shares_outstanding.kind === "INSTANT" && isNum(t.shares_outstanding.v) ? [{ end: t.shares_outstanding.end, v: t.shares_outstanding.v }] : [];
  return { units: f.units || {}, years: f.fiscalYears || [], coverage: { ttmThrough: f.ttmThrough || null },
           annual: { revenue: list(a.revenue), shares_outstanding: list(a.shares_outstanding), diluted_weighted_average_shares: list(a.diluted_weighted_average_shares),
                     free_cash_flow: list(a.free_cash_flow) },
           quarterly: { shares_outstanding: qShares },
           ttm: t.free_cash_flow && isNum(t.free_cash_flow.v) ? { free_cash_flow: { v: t.free_cash_flow.v, through: t.free_cash_flow.through || null } } : {} };
}
const NACHZIEHEN = new Set(["REPORTING_CURRENCY_MISMATCH", "NON_USD_REPORTING"]);
export function revalue(r, fxStore) {
  const f = r && r.fundamentals;
  if (!f || f.available === false || !f.valuation || r.fundamentalStale) return false;
  const v = f.valuation, pc = priceInCurrency(r.price);
  if (v.marketCap && !v.marketCap.currency && !v.fx) { v.marketCap.currency = pc.currency; return true; }
  if (v.marketCap || !NACHZIEHEN.has(v.marketCapReason) || !isNum(pc.value) || pc.value <= 0) return false;
  const g = r.geschaeftszahlen || {};
  const berichtet = reportingCurrencyOf(f.units);
  const fx = berichtet && berichtet !== pc.currency ? fxFor(fxStore, berichtet, pc.currency, r.price && r.price.date) : null;
  const neu = Projection.valuationOf(miniModel(f), g, pc.value, null, [], { priceCurrency: pc.currency, foreignCheck: false, fx });
  if (!neu.marketCap) {
    /* Aktienzahl nicht plausibel (BP: Zaehlung je ADS zu sechs Aktien, Kurs je Aktie): den Grund festhalten, sonst nimmt
       core/europe-fundamentals.js die gemeldete Zahl. */
    if (neu.marketCapReason === "IMPLAUSIBLE_SHARE_BASIS") { v.marketCapReason = neu.marketCapReason; return true; }
    return false;
  }
  f.valuation = Object.assign(neu, { context: v.context || null });
  kompaktAngleichen(g, neu);
  if (g.berichtswaehrung === undefined && berichtet && g.status === "CALCULATED") g.berichtswaehrung = berichtet;
  r.metrics = r.metrics || {}; r.metricStatus = r.metricStatus || {};
  for (const [key, x] of [["f_pe", neu.pe], ["f_ps", neu.ps], ["f_fcfYield", neu.fcfYield]]) {
    const val = x && isNum(x.value) ? Contract.shippedNumber(x.value) : null;
    r.metrics[key] = val; r.metricStatus[key] = isNum(val) ? "CALCULATED" : (r.metricStatus[key] === "STALE_FUNDAMENTALS" ? "STALE_FUNDAMENTALS" : "SOURCE_MISSING");
  }
  return true;
}

/* Berichtswaehrung im Kompaktblock (discover/engines/unternehmen.js seit 20.12.2026): Dateien von vorher nannten sie nur,
   wenn sie von der Kurswaehrung abwich; die Aktienseite las Lonza-Zahlen in CHF deshalb als Euro. */
function berichtswaehrungNachtragen(r) {
  const g = r && r.geschaeftszahlen, f = r && r.fundamentals;
  if (!g || g.status !== "CALCULATED" || g.berichtswaehrung || !f) return;
  const b = reportingCurrencyOf(f.units);
  if (b) g.berichtswaehrung = b;
}

/* Dividendenrendite ohne Rohdaten einordnen (20.12.2026, MBG.DE 11,7 %): Zeitraum dazuschreiben und Veraltetes als
   veraltet kennzeichnen, mit derselben Regel wie beim Abruf (Unternehmen.dividendeVerorten). Idempotent. */
export function dividendePruefen(r) {
  const g = r && r.geschaeftszahlen, l = r && r.fundamentals && r.fundamentals.latest;
  if (!g || g.dividendenRenditeStatus !== "CALCULATED" || g.dividendenZeitraum || !l) return false;
  const t = l.ttm || {}, dp = l.annual && l.annual.dividends_paid;
  const dz = g.basis === "TTM" && t.dividends_paid && isNum(t.dividends_paid.v) ? { art: "TTM", bis: t.dividends_paid.end }
           : dp ? { art: "GJ", fy: l.fiscalYear || (r.fundamentals.latestFiscalYear ?? null), bis: dp.end } : null;
  if (!dz) return false;
  Unternehmen.dividendeVerorten(g, dz, r.price && r.price.date);
  return true;
}

/* Kursbasis nachziehen (25.12.2026): acht Paris-Titel (LVMH, Air Liquide, AXA ...) trugen den Kurs vom 09.10.2026 weiter, weil
   ihre Kursreihe am Abruftag dort endete und der Reindex keinen neuen Kurs las. Die Aktienseite rechnet mit dem frischen
   Schluss, Boersenwert im Reel und Median des Bewertungsvergleichs aber mit dieser Datei. Liegt der juengste Schluss der
   Kursreihe mehr als priceMaxAgeDays nach dem gespeicherten, wird die Bewertung im selben Verhaeltnis fortgeschrieben;
   Gewinn, Umsatz und Aktienzahl bleiben. Haeufiger nicht: sonst aenderten sich taeglich alle Dateien. */
export function kursNachziehen(r, price, fxStore) {
  const old = r && r.price, f = r && r.fundamentals, v = f && f.valuation;
  if (!old || !isNum(old.value) || old.value <= 0 || !price || !isNum(price.value) || (price.currency || "EUR") !== (old.currency || "EUR")) return false;
  if (!(Date.parse(price.date) - Date.parse(old.date) > RULES.priceMaxAgeDays * 864e5)) return false;
  let k = price.value / old.value, kf = k, fx = null;
  if (v && v.fx) { fx = fxFor(fxStore, v.fx.from, v.fx.to, price.date); if (!fx) return false; kf = k * v.fx.rate / fx.rate; }
  const g = r.geschaeftszahlen || {}, m = r.metrics || {}, note = (x) => { if (x && fx && typeof x.calculation === "string") x.calculation = x.calculation.split(v.fx.date).join(fx.date); };
  r.price = { value: price.value, date: price.date, currency: old.currency || price.currency };
  if (v) {
    if (isNum(v.price)) v.price = Contract.shippedNumber(v.price * k);
    if (v.marketCap && isNum(v.marketCap.value)) v.marketCap.value = Contract.shippedNumber(v.marketCap.value * k);
    for (const [x, key, q] of [[v.pe, "f_pe", kf], [v.ps, "f_ps", kf], [v.fcfYield, "f_fcfYield", 1 / kf]]) if (x && isNum(x.value)) { x.value = Contract.shippedNumber(x.value * q); note(x); if (isNum(m[key])) m[key] = x.value; }
    if (fx) v.fx = { ...v.fx, rate: fx.rate, date: fx.date };
  }
  if (isNum(g.kgv)) { g.kgv = v && v.pe && isNum(v.pe.value) ? Math.round(v.pe.value * 100) / 100 : Math.round(g.kgv * kf * 100) / 100; if (fx && g.kgvFx) g.kgvFx = v.fx; }
  if (isNum(g.dividendenRendite)) g.dividendenRendite = Math.round(g.dividendenRendite / kf * 1e4) / 1e4;
  if (g.dividendenZeitraum && g.dividendenRenditeStatus === "CALCULATED") { const dz = g.dividendenZeitraum; delete g.dividendenZeitraum; Unternehmen.dividendeVerorten(g, dz, price.date); }
  const pv = f && f.priceVsFundamentals;
  if (pv && pv.price && isNum(pv.price.change)) { pv.price.change = Contract.shippedNumber((1 + pv.price.change) * k - 1); pv.price.to = price.date; }
  return true;
}

/** Kursangaben eines gespeicherten Titels fuer die Projektion, wie beim Abruf (project). */
function bewertungsAngaben(r, fxStore) {
  const pc = priceInCurrency(r.price), v = (r.fundamentals && r.fundamentals.valuation) || {}, b = reportingCurrencyOf(r.fundamentals && r.fundamentals.units);
  const fx = b && b !== pc.currency ? v.fx || fxFor(fxStore, b, pc.currency, r.price && r.price.date) : null;
  return { finanz: FINANZ_TEMPLATES.has(r.fetch && r.fetch.reportingTemplate), price: pc.value, priceStatus: pc.value === null ? "SOURCE_MISSING" : "CALCULATED", priceCurrency: pc.currency, priceDate: (r.price && r.price.date) || null, fx };
}

/** Stand des Abgleichs mit den amtlichen Jahresberichten fuer Index und Laufbericht. */
export function abgleichZaehlen(list) {
  const out = { titles: list.length, checked: 0, consistent: 0, correctedTitles: 0, correctedValues: 0, filledValues: 0, withheldTitles: 0, definitionTitles: 0, otherStatement: 0, notComparable: 0, noReport: 0 };
  for (const x of list) {
    if (x.status === "CHECKED") out.checked++; else if (x.status === "OTHER_STATEMENT") out.otherStatement++; else if (x.status === "NO_REPORT") out.noReport++; else out.notComparable++;
    if (x.corrected || x.filled) out.correctedTitles++;
    out.correctedValues += x.corrected || 0; out.filledValues += x.filled || 0;
    if (x.withheld) out.withheldTitles++;
    if (x.definition) out.definitionTitles++;
    if (x.status === "CHECKED" && !x.corrected && !x.filled && !x.withheld) out.consistent++;
  }
  return out;
}

/** Bewertung im Vergleich zum Median der europaeischen Titel; Index neu. Schreibt nur geaenderte Dateien. */
export function reindex(out, { today, run = null, notFound = null, root = ROOT } = {}) {
  mkdirSync(out, { recursive: true });
  const records = loadExisting(out);
  const prev = loadIndex(out) || {};
  const list = [...records.values()].sort((a, b) => a.securityId.localeCompare(b.securityId));
  const before0 = new Map(list.map((r) => [r.securityId, serialize(r)]));
  const fxStore = loadFxStore(root);
  /* Zuerst der Anbieterstand wie vor der letzten amtlichen Korrektur, dann Bewertung und Plausibilitaet, dann der Abgleich mit
     den gespeicherten amtlichen Jahresberichten (europe-official.mjs; ohne Netz, idempotent). */
  const official = loadOfficial(root), abgleich = new Map();
  for (const r of list) {
    undoOfficial(r);
    kursNachziehen(r, priceOf(root, r.securityId).price, fxStore);
    revalue(r, fxStore); berichtswaehrungNachtragen(r); dividendePruefen(r); Plausibility.apply(r);
    abgleich.set(r.securityId, applyOfficial(r, official, (x) => bewertungsAngaben(x, fxStore)));
  }
  const context = Object.assign(Projection.valuationContext(list.map((r) => r.metrics && r.metrics.f_pe), list.map((r) => r.metrics && r.metrics.f_ps)),
    { universe: "EUROPE_FISCAL", note: "Median der europaeischen Titel mit Geschaeftszahlen aus Fiscal.ai (KGV, KUV zwischen 0 und 500)" });
  for (const r of list) {
    const v = r.fundamentals && r.fundamentals.valuation;
    const before = before0.get(r.securityId);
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
    officialCheck: { version: official.version, ...abgleichZaehlen([...abgleich.values()]) },
    valuationContext: context,
    entries: list.map((r) => ({ securityId: r.securityId, ticker: r.ticker, name: r.name, companyKey: r.companyKey,
      available: !!(r.fundamentals && r.fundamentals.available), latestFiscalYear: r.fundamentals ? r.fundamentals.latestFiscalYear || null : null,
      ttmThrough: r.fundamentals ? r.fundamentals.ttmThrough || null : null, hasValuation: !!(r.fundamentals && r.fundamentals.valuation && r.fundamentals.valuation.available),
      fetchedAt: r.fetch ? r.fetch.fetchedAt : null, nextCheck: r.fetch ? r.fetch.nextCheck : null,
      ...(r.fundamentals && r.fundamentals.reason === "WITHHELD_IMPLAUSIBLE" ? { withheld: true } : {}) })),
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
  if (mode === "reindex") return { index: reindex(out, { today, root }), fetched: [], errors: [], skipped: [], planned: [] };
  const fxStore = loadFxStore(root);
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
    const rec = project({ statements, sec: item.sec, companyKey: item.companyKey, price: priceOf(root, item.securityId), today, generatedAt, fxStore });
    writeFileSync(join(out, item.securityId + ".json"), serialize(rec));
    const v = rec.fundamentals.valuation || {};
    fetched.push({ ticker: item.ticker, reason: item.reason, years: (rec.fundamentals.fiscalYears || []).length, ttmThrough: rec.fundamentals.ttmThrough || null,
                   template: rec.fetch.reportingTemplate, currency: rec.fetch.currency, hook: !!rec.hook, pe: v.pe ? v.pe.value : null,
                   valuationReason: v.marketCapReason || v.peReason || v.reason || null, unitsSeen: rec.fetch.unitsSeen || null });
    log(`${item.ticker} ${item.companyKey}: ${(rec.fundamentals.fiscalYears || []).length} GJ, TTM ${rec.fundamentals.ttmThrough || "-"}, Credits ${ledger.used}`);
  }
  const runInfo = { finishedAt: generatedAt, scope, mode, planned: todo.length, fetched: fetched.length, errors: errors.length, skipped: skipped.length,
                    credits: ledger.used, fatal: ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null };
  const index = reindex(out, { today, root, run: runInfo, notFound: [...notFound.values()].sort((a, b) => a.securityId.localeCompare(b.securityId)) });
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
  const o = res.index && res.index.officialCheck;
  if (o) L.push("", `Abgleich mit amtlichen Jahresberichten: ${o.checked} von ${o.titles} Titeln verglichen, ${o.consistent} stimmig, ${o.correctedTitles} korrigiert (${o.correctedValues} Werte ersetzt, ${o.filledValues} ergaenzt), ${o.withheldTitles} mit zurueckgehaltenem Wert, ${o.definitionTitles} mit anderer Abgrenzung, ${o.otherStatement} mit anderem amtlichen Abschluss, ${o.notComparable} nicht vergleichbar (Periode, Waehrung), ${o.noReport} ohne lesbaren Bericht. Fehlerquote: ${o.checked ? (100 * (o.checked - o.consistent) / o.checked).toFixed(1) : "0"} % der verglichenen Titel.`);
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
