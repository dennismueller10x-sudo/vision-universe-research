#!/usr/bin/env node
/* Europa-Tageskurse aus Fiscal.ai prices/daily (Firecrawl Alexandria) im taeglichen Refresh, Marketstack nur fuer den Rest.
 *
 * Vorbereitet am 23.12.2026 fuer die Abloesung von Marketstack (Owner: "fertig bauen, aber erst nach der internen
 * Kostenentscheidung einschalten"). EIN Schalter: Feld "enabled" in core/registry/europe-price-source.json (Standard false).
 * Solange er aus ist, laeuft der Refresh byte-gleich wie bisher (nur Marketstack); dieser Code wird nicht einmal geladen.
 *
 * Ablauf bei eingeschaltetem Schalter (scripts/marketstack/europe-discover-refresh.mjs#refreshPublication):
 *   1. Leitweg je Titel (routeTitles): Fiscal fuer alle Titel des Refresh-Plans AUSSER den Eintraegen in marketstackOnly
 *      (Abdeckungspruefung: von Fiscal nicht gefunden, Waehrungsfehler, Benchmark) und Titeln ohne Fiscal-Schluessel.
 *      Titel des zweiten Preiswegs (FISCAL_CLOSE) und bekannt ungueltige/delistete Titel sind gar nicht im Plan.
 *   2. Je Fiscal-Titel EIN Aufruf prices/daily (1 Credit) fuer das Fenster [letzter Schluss - lookbackDays, heute].
 *   3. Pruefung (fiscalDailyResult), sonst RUECKFALL auf Marketstack im selben Lauf (kein Titel geht verloren):
 *        - Waehrung der Antwort = Waehrung der Notierung (GBX bleibt GBX), sonst FISCAL_CURRENCY_MISMATCH;
 *        - Fiscal hat den letzten veroeffentlichten Tag, und sein Schluss weicht hoechstens overlapTolerance (0,5 %) vom
 *          veroeffentlichten Schluss ab (FISCAL_OVERLAP_MISMATCH). Fiscal ist auf den juengsten Stand bereinigt
 *          (core/europe-price-adjustment.js: "normiert auf den juengsten Stand"); der juengste Schluss ist deshalb der
 *          rohe Schluss. Liegt zwischen letztem veroeffentlichtem Tag und heute ein Split oder Ex-Dividenden-Tag, ist der
 *          bereinigte Vortag kleiner als der veroeffentlichte rohe Schluss: dieser Titel nimmt an diesem Tag Marketstack
 *          (rohe Kurse wie bisher, split_factor). So entsteht beim Quellwechsel kein Sprung;
 *        - Fiscal hat die juengste abgeschlossene Sitzung des Handelsplatzes (sonst FISCAL_LAGGING) und mindestens
 *          einen neuen Tag (FISCAL_NO_NEW_SESSION);
 *        - Fehler, Budget, Zeitbudget, Kontofehler (fatal): Rueckfall fuer diesen und alle weiteren Titel.
 *      Danach laufen die unveraenderten Tore des Refresh (Close-Evaluator, Sprung an der Naht, Kontinuitaet, Aufnahme-Tor,
 *      5-%-Isolation). Ein Sprung, den der Evaluator meldet, wird nie verbunden (wie bisher).
 *   4. Herkunft: jeder Fiscal-Tag steht in provenance.closeSource.dates der Reihe (series/ und series-long/), der Lauf in
 *      manifest.refresh.fiscalDaily und manifest.fiscalDaily (nur Zaehlungen, Credits je Monat).
 *
 * Credits: Vorpruefung im Workflow (credit-balance.mjs --need=max(minBalance, geplante Credits)); im Code harte Deckel
 * je Lauf (runCap <= POLICY.runHardCap) und je Monat (monthlyCap <= POLICY.monthlyHardCap, manifest.fiscalDaily.creditsByMonth).
 *
 * LIZENZ (core/rights/fiscal-display.json, Schedule D-1.0.0): Fiscal-Antworten bleiben im Speicher; Logs und Manifest nur
 * Zaehlungen. Ob die Schlusskurse aus Fiscal im oeffentlichen Repository liegen duerfen, ist eine offene Owner-Entscheidung
 * (D.3(a)/(b): kein Datensatz, kein systematisches Vorhalten in einem eigenen Archiv); siehe PR-Beschreibung.
 *
 *   node scripts/firecrawl/europe-fiscal-daily.mjs schalter   # an=true|false, need=N fuer GITHUB_OUTPUT (ohne Anbieter)
 *   node scripts/firecrawl/europe-fiscal-daily.mjs plan       # Leitweg-Zaehlung (ohne Anbieter)
 */
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { companyKeyOf, KEYS_REL } from "./europe-fundamentals.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Calendar = require("../../core/europe-exchange-calendar.js");

export const CONFIG_REL = "core/registry/europe-price-source.json";
export const FISCAL_ENDPOINT = "fiscal-ai:prices/daily"; // = europe-discover-chart-quality.mjs#FISCAL_ENDPOINT
export const POLICY = Object.freeze({
  version: "europe-fiscal-daily-1", kind: "FISCAL_DAILY_CLOSE", provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA",
  rightsRef: "core/rights/fiscal-display.json", basis: "LATEST_CLOSE_UNADJUSTED_AT_FETCH",
  overlapTolerance: 0.005, lookbackDays: 10, runHardCap: 900, monthlyHardCap: 20000, minBalance: 1000,
});
const DAY = 86400000;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const hash = (v) => sha(JSON.stringify(v));
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const round = (x) => Number(x.toFixed(x < 1 ? 6 : 4));
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

/** Konfiguration lesen und pruefen (wirft bei Formfehlern; ein kaputter Schalter darf nie still "an" bedeuten). */
export function validConfig(c) {
  if (!c || c.schema !== "vu-europe-price-source-1") throw Error("PRICE_SOURCE_CONFIG_SCHEMA");
  const f = c.fiscalDaily;
  if (!f || typeof f.enabled !== "boolean") throw Error("PRICE_SOURCE_SWITCH_NOT_BOOLEAN");
  const b = f.budget || {};
  for (const [k, max] of [["runCap", POLICY.runHardCap], ["monthlyCap", POLICY.monthlyHardCap]])
    if (!Number.isSafeInteger(b[k]) || b[k] < 1 || b[k] > max) throw Error("PRICE_SOURCE_BUDGET_" + k);
  if (!Number.isSafeInteger(b.minBalance) || b.minBalance < POLICY.minBalance) throw Error("PRICE_SOURCE_MIN_BALANCE");
  if (!Number.isSafeInteger(f.pauseMs) || f.pauseMs < 0) throw Error("PRICE_SOURCE_PAUSE");
  if (!Number.isSafeInteger(f.concurrency) || f.concurrency < 1 || f.concurrency > 8) throw Error("PRICE_SOURCE_CONCURRENCY");
  if (!Number.isSafeInteger(f.timeBudgetMinutes) || f.timeBudgetMinutes < 1 || f.timeBudgetMinutes > 40) throw Error("PRICE_SOURCE_TIME_BUDGET");
  if (!f.marketstackOnly || typeof f.marketstackOnly !== "object") throw Error("PRICE_SOURCE_MARKETSTACK_ONLY");
  for (const [id, v] of Object.entries(f.marketstackOnly)) if (!/^ref_/.test(id) || typeof v?.reason !== "string" || !v.reason) throw Error("PRICE_SOURCE_MARKETSTACK_ONLY_ENTRY:" + id);
  return c;
}
export function loadConfig(root = ROOT) { return validConfig(JSON.parse(readFileSync(join(root, CONFIG_REL), "utf8"))); }

/** Leitweg je Titel des Marketstack-Plans (operations aus planRefresh). Rueckgabe Fiscal- und Marketstack-Listen mit Grund. */
export function routeTitles({ catalog, operations, config, overrides = {} }) {
  const byId = new Map(catalog.securities.map((s) => [s.securityId, s])), only = config.fiscalDaily.marketstackOnly, fiscal = [], marketstack = [];
  for (const op of operations) {
    const s = byId.get(op.securityId), o = only[op.securityId];
    if (o) { marketstack.push({ op, reason: "CONFIG_MARKETSTACK_ONLY:" + o.reason }); continue; }
    const companyKey = s ? companyKeyOf(s, overrides) : null;
    if (!companyKey) { marketstack.push({ op, reason: "NO_FISCAL_KEY" }); continue; }
    fiscal.push({ op, companyKey });
  }
  return { fiscal, marketstack };
}

/** Juengste abgeschlossene Sitzung des Handelsplatzes zum Zeitpunkt now (Regelkalender). */
export function latestSession(mic, now) {
  return Calendar.sessions(mic, addDays(now.slice(0, 10), -14), now.slice(0, 10)).filter((x) => Date.parse(x.close) <= Date.parse(now)).map((x) => x.date).at(-1) || null;
}

/** Tagesschluesse aus einer prices/daily-Antwort (nur im Speicher). Gleiche Felder wie europe-close-fill.mjs#fiscalBars. */
export function bars(body) {
  const list = Array.isArray(body?.prices) ? body.prices : Array.isArray(body?.data) ? body.data : [];
  const out = new Map();
  for (const b of list) {
    const d = String(b?.date ?? "").slice(0, 10), k = ["closePrice", "close", "price"].find((x) => Number(b?.[x]) > 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && k) out.set(d, Number(b[k]));
  }
  return { bars: out, currency: typeof body?.tradingCurrency === "string" ? body.tradingCurrency.toUpperCase() : null };
}

/** Fiscal-Antwort -> Ergebnis in der Form von collect() (europe-discover-refresh.mjs) oder {fallback: Grund}.
 *  op: Operation des Refresh-Plans; published: letzter veroeffentlichter Schluss [Datum, Schluss]. */
export function fiscalDailyResult(body, { op, published, now, tolerance = POLICY.overlapTolerance }) {
  if (!body || typeof body !== "object") return { fallback: "FISCAL_EMPTY_RESPONSE" };
  const { bars: b, currency } = bars(body), l = op.listing, today = now.slice(0, 10);
  if (currency !== l.currency) return { fallback: "FISCAL_CURRENCY_MISMATCH" };
  const anchor = b.get(published[0]);
  if (!anchor) return { fallback: "FISCAL_OVERLAP_DAY_MISSING" };
  if (Math.abs(anchor / published[1] - 1) > tolerance) return { fallback: "FISCAL_OVERLAP_MISMATCH" };
  const latest = latestSession(l.mic, now), days = [...b.keys()].filter((d) => d > published[0] && d <= today).sort();
  if (!days.length) return { fallback: "FISCAL_NO_NEW_SESSION" };
  if (latest && days.at(-1) < latest) return { fallback: "FISCAL_LAGGING" };
  const rawSha256 = hash(body), id = "fiscal-daily-" + rawSha256.slice(0, 16);
  const response = { id, sha256: rawSha256, status: 200, endpoint: FISCAL_ENDPOINT, params: { exchange: l.mic, symbols: l.providerTicker } };
  const observations = days.map((d) => {
    const close = round(b.get(d)), raw = { date: d, close, symbol: l.providerTicker, exchange: l.mic, price_currency: l.currency };
    const normalized = { tradingDate: d, providerTicker: l.providerTicker, providerExchange: l.mic, close, currency: l.currency };
    return { raw, normalized, provenance: { rawSha256, normalizedSha256: hash(normalized), rawResponseId: id, responses: [response] } };
  });
  return { ok: true, complete: true, observations, responses: [{ sha256: rawSha256 }], attempts: 1, fiscalDaily: true };
}

/** Fiscal-Teil des Refresh. call(companyKey, {startDate, endDate}) -> {body}|{error}|{skipped}; ledger {budget, used, calls, fatal}.
 *  Rueckgabe: results (securityId -> Ergebnis), fallbackOps (an Marketstack), summary (nur Zaehlungen). */
export async function collectFiscalDaily({ baseline, operations, config, call, ledger, now, overrides = {}, clock = Date.now, deadline = null, log = () => {} }) {
  const month = now.slice(0, 7), prev = baseline.manifest.fiscalDaily || {}, spent = (prev.creditsByMonth || {})[month] || 0;
  const { fiscal, marketstack } = routeTitles({ catalog: baseline.catalog, operations, config, overrides });
  const b = config.fiscalDaily.budget;
  ledger.budget = Math.max(0, Math.min(ledger.budget ?? b.runCap, b.runCap, POLICY.runHardCap, b.monthlyCap - spent));
  const results = new Map(), fallbackOps = marketstack.map((x) => x.op), fallback = {}, routed = {};
  for (const x of marketstack) bump(routed, x.reason.split(":")[0]);
  const summary = { version: POLICY.version, planned: fiscal.length, marketstackOnly: marketstack.length, routed, budget: ledger.budget, monthSpentBefore: spent, called: 0, fiscal: 0, fallback };
  // Mehrere Aufrufe gleichzeitig (config.concurrency, je Aufruf pauseMs Pause): ~700 Titel in rund 15 Minuten beim
  // Hobby-Tarif (100 Anfragen je Minute). Credits werden vor jedem Aufruf synchron gebucht (Deckel exakt).
  const one = async ({ op, companyKey }) => {
    const back = (reason) => { fallbackOps.push(op); bump(fallback, reason); };
    if (ledger.fatal) return back("FISCAL_ACCOUNT_STOPPED");
    if (deadline !== null && clock() >= deadline) return back("FISCAL_TIME_BUDGET");
    if (ledger.used + 1 > ledger.budget) return back("FISCAL_BUDGET");
    const published = baseline.series.get(op.securityId)?.points?.at(-1);
    if (!published || published[0] !== op.from) return back("PUBLISHED_LAST_MISMATCH");
    ledger.used++; ledger.calls++; summary.called++; // 1 Credit je prices/daily-Aufruf, vor dem Aufruf gebucht
    const r = await call(companyKey, { startDate: addDays(op.from, -POLICY.lookbackDays), endDate: op.to });
    if (r.fatal && !ledger.fatal) ledger.fatal = r.error || { code: "FATAL" };
    if (r.skipped) return back("FISCAL_BUDGET");
    if (r.error) return back(/not.?found/i.test(String(r.error.code) + " " + String(r.error.message)) ? "FISCAL_NOT_FOUND" : "FISCAL_ERROR");
    const res = fiscalDailyResult(r.body, { op, published, now });
    if (res.fallback) return back(res.fallback);
    results.set(op.securityId, res); summary.fiscal++;
  };
  const queue = fiscal.slice(), workers = Math.max(1, Math.min(config.fiscalDaily.concurrency || 1, 8));
  await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) await one(queue.shift()); }));
  summary.credits = ledger.used; summary.fatal = ledger.fatal ? String(ledger.fatal.code || ledger.fatal.status || "FATAL") : null;
  summary.marketstack = fallbackOps.length;
  log(`Fiscal-Tageskurse: ${summary.fiscal} von ${summary.planned} ueber Fiscal, ${fallbackOps.length} ueber Marketstack, Credits ${ledger.used}/${ledger.budget}` +
    (Object.keys(fallback).length ? `, Rueckfall ${Object.entries(fallback).sort().map(([k, v]) => k + " " + v).join(", ")}` : ""));
  return { results, fallbackOps, summary };
}

/** Manifest-Block (nur Zaehlungen): Credits je Monat und die letzten Laeufe. */
export function manifestBlock(prev, summary, now) {
  const month = now.slice(0, 7), creditsByMonth = { ...((prev && prev.creditsByMonth) || {}) };
  creditsByMonth[month] = (creditsByMonth[month] || 0) + (summary.credits || 0);
  const run = { at: now, planned: summary.planned, fiscal: summary.fiscal, marketstack: summary.marketstack, credits: summary.credits, fallback: summary.fallback, fatal: summary.fatal };
  return { kind: POLICY.kind, version: POLICY.version, provider: POLICY.provider, via: POLICY.via, rightsRef: POLICY.rightsRef, basis: POLICY.basis,
    configRef: CONFIG_REL, creditsByMonth, runs: [...(((prev && prev.runs) || [])), run].slice(-30) };
}

/** Fiscal-Aufruf ueber Firecrawl (nur im Workflow mit FIRECRAWL_API_KEY); 429 einmal nach 30 s wiederholt. */
export async function firecrawlCall({ pauseMs }) {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw Error("FIRECRAWL_API_KEY fehlt");
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  // Credits bucht collectFiscalDaily (Deckel); callFiscal bekommt nur Pause und Fehlererkennung (fatal = Konto/Tarif).
  return async (companyKey, { startDate, endDate }) => {
    const opts = { companyKey, startDate, endDate }, inner = { budget: Infinity, used: 0, calls: 0, fatal: null, pauseMs };
    let r = await callFiscal(key, "prices/daily", opts, inner);
    if (r.error && r.error.status === 429 && !inner.fatal) { await new Promise((ok) => setTimeout(ok, 30000)); r = await callFiscal(key, "prices/daily", opts, inner); }
    return inner.fatal ? { ...r, fatal: true } : r;
  };
}

async function main() {
  const cmd = process.argv[2], root = ROOT, config = loadConfig(root);
  if (cmd === "schalter") {
    const f = config.fiscalDaily, lines = [`an=${f.enabled}`, `need=${Math.max(f.budget.minBalance, f.budget.runCap)}`, `pause_ms=${f.pauseMs}`, `zeit_min=${f.timeBudgetMinutes}`];
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join("\n") + "\n");
    console.log(`Fiscal-Tageskurse: Schalter ${f.enabled ? "AN" : "AUS"} (${CONFIG_REL}); Guthaben-Vorpruefung ${lines[1].slice(5)} Credits, Laufdeckel ${f.budget.runCap}, Monatsdeckel ${f.budget.monthlyCap}`);
    return;
  }
  if (cmd === "plan") {
    const { loadBaseline, planRefresh } = await import("../marketstack/europe-discover-refresh.mjs");
    const baseline = await loadBaseline(root), plan = planRefresh(baseline.catalog, new Date().toISOString());
    const overrides = existsSync(join(root, KEYS_REL)) ? (JSON.parse(readFileSync(join(root, KEYS_REL), "utf8")).keys || {}) : {};
    const r = routeTitles({ catalog: baseline.catalog, operations: plan.operations, config, overrides });
    console.log(`Leitweg (Schalter ${config.fiscalDaily.enabled ? "AN" : "AUS"}): Fiscal ${r.fiscal.length}, Marketstack ${r.marketstack.length} (+ DAX-Vergleich EXS1 und Fiscal-Preisweg-Titel getrennt)`);
    return;
  }
  throw Error("Aufruf: europe-fiscal-daily.mjs schalter|plan");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 300)); process.exit(1); });
