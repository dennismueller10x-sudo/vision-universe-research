#!/usr/bin/env node
/* Zweiter Preisweg: Fiscal.ai-Tagesschluesse als Reihenquelle fuer deutsche Indexmitglieder, die Marketstack nicht liefert.
 *
 * Regel (Owner-Vorgabe 20.12.2026: alle DAX-, MDAX-, SDAX- und TecDAX-Mitglieder gehoeren ins Europa-Universum):
 * Liefert Marketstack die Xetra-Linie eines Indexmitglieds nicht (HTTP 422 no_valid_symbols_provided in der juengsten
 * Aufnahme, hoechstens POLICY.evidenceMaxAgeDays alt), wird es mit den Fiscal.ai-Tagesschluessen derselben Xetra-Linie
 * aufgenommen (companyKey = MIC + offizielles Xetra-Kuerzel der ISIN, z. B. XETR_SHA0). Fiscal ist die Preisquelle der
 * letzten Wahl; Marketstack bleibt die Kursquelle (Owner 20.12.2026): die Historie wird einmalig geladen, danach nur
 * einmal pro Woche im bestehenden Lueckenlauf (europe-close-fill.yml) aktualisiert, aus demselben Monatsdeckel (250, bis 22.12.2026 300) wie
 * die Lueckenfuellung; kein Tageslauf, keine Nebenwerte. Sobald Marketstack das Symbol liefert, wechselt der Titel zurueck.
 *
 * Kennzeichnung: quoteBasis.kind FISCAL_CLOSE, priceBasis/Reihen-basis FISCAL_ADJUSTED_CLOSE, provenance.provider
 * FISCAL_AI mit closeOnly: true. Fiscal ist von der Quelle bereinigt (Dividenden, Kapitalmassnahmen) und hat kein Hoch/
 * Tief; es wird nichts umgerechnet und nichts erfunden. Weil eine bereinigte Reihe sich nach jeder Dividende rueckwirkend
 * aendert, ersetzt jeder Wochenlauf die ganze Reihe durch den neuen Fiscal-Stand (1 Credit je Titel, ganze Historie)
 * statt anzuhaengen; der letzte Schluss darf nie aelter werden als der veroeffentlichte.
 *
 * Gleiche Tore wie die Marketstack-Aufnahme (scripts/marketstack/europe-discover-admission.mjs, buildSecurity mit
 * candidate.fiscal): Identitaet nur ueber die Mitgliederdatei (GLEIF-LEI zur ISIN, aktive Xetra-Bargeldlinie, EUR),
 * Close-Evaluator in der dokumentierten Variante FISCAL_CLOSE (europe-discover-chart-quality.mjs), ungeklaerte Brueche
 * werden nie verbunden (nur das Stueck nach dem letzten kritischen Datum), Sitzungsnachweis, Aufnahme-Tor je Aktie,
 * 5-%-Isolation. Fiscal muss fuer den Schluessel XETR, EUR und den Status active melden.
 *
 * Wechsel zurueck zu Marketstack: `due-marketstack` nennt alle Fiscal-Titel; jeder Aufnahme- und Refresh-Lauf
 * (europe-discover-refresh.yml taeglich und Aufnahme, europe-close-fill.yml woechentlich vor dem Fiscal-Abruf) ruft dafuer
 * die Marketstack-Aufnahme mit --replaceFiscal auf (/eod, bei HTTP 422 Ticker-Suche mit ISIN-Bindung). Besteht die
 * Marketstack-Reihe das Tor, ersetzt sie den Fiscal-Eintrag sofort (gleiche securityId); sonst bleibt Fiscal.
 *
 * Credits: 1 je Titel und Lauf, Lauf-Obergrenze --budget (hart POLICY.budgetHardCap), Monatsdeckel --monthly-cap
 * gemeinsam mit der Lueckenfuellung (manifest.fill.creditsByMonth + manifest.fiscalSource.creditsByMonth <= 250). Ein Titel, dessen letzter Schluss schon die letzte abgeschlossene XETR-Sitzung
 * ist, wird nicht abgefragt.
 *
 * LIZENZ (core/rights/fiscal-display.json): Anzeige in der eigenen App; Fiscal-Antworten bleiben im Speicher des Laufs,
 * committet wird nur die Anzeige-Reihe; Bericht, Manifest und Log enthalten nur Zaehlungen und Datumsangaben.
 *
 *   node scripts/firecrawl/europe-fiscal-close-source.mjs missing                 # fehlende Indexmitglieder (ISIN-Liste)
 *   node scripts/firecrawl/europe-fiscal-close-source.mjs due-marketstack         # Fiscal-Titel fuer die Marketstack-Pruefung
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-fiscal-close-source.mjs admission --budget=10 [--isins=...]
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-fiscal-close-source.mjs refresh --budget=10 --monthly-cap=250
 *   node scripts/firecrawl/europe-fiscal-close-source.mjs --record-failed=DATEI --run-id=N   # Credits eines gescheiterten Laufs buchen
 * Optionen: --out=DIR (Standard discover/data/europe), --root=DIR, --now=ISO, --dry-run, --report=DATEI, --ledger-out=DATEI
 *
 * Credit-Buchfuehrung wie europe-close-fill.mjs: ein Lauf, der nach Abrufen scheitert, schreibt seine Credits mit
 * --ledger-out in eine Datei; der Workflow traegt sie mit --record-failed nach (nur manifest.fiscalSource.creditsByMonth,
 * je Lauf-Nummer einmal). So bleibt der gemeinsame Monatsdeckel auch nach einem gescheiterten Lauf richtig.
 */
import { readFileSync, existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBaseline, isFiscalCloseSource } from "../marketstack/europe-discover-refresh.mjs";
import { admissionCandidates, buildSecurity, mergeAdmission, writeAdmission, coordinates, ADMISSION_POLICY } from "../marketstack/europe-discover-admission.mjs";
import { MEMBERS_PATH, SCOPES } from "../marketstack/europe-index-members.mjs";
import { FISCAL_ENDPOINT } from "../marketstack/europe-discover-chart-quality.mjs";
import { fiscalBars, calendarBinding } from "./europe-close-fill.mjs";
import { checkRights, KEYS_REL } from "./europe-fundamentals.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Calendar = require("../../core/europe-exchange-calendar.js");
const Isolation = require("../../core/europe-publication-isolation.js");

export const OUT_REL = "discover/data/europe";
export const POLICY = Object.freeze({
  version: "europe-fiscal-close-source-1", provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", quoteKind: "FISCAL_CLOSE", basis: "FISCAL_ADJUSTED_CLOSE",
  rightsRef: "core/rights/fiscal-display.json", scopes: [SCOPES.INDEX], evidenceMaxAgeDays: 45,
  monthlyCap: 250, budgetHardCap: 40, providerErrorType: ADMISSION_POLICY.alternatives.providerErrorType,
  rule: "Deutsche Indexmitglieder (DAX, MDAX, SDAX, TecDAX), deren Xetra-Linie Marketstack nicht liefert (HTTP 422), werden mit Fiscal.ai-Tagesschluessen derselben Xetra-Linie veroeffentlicht (FISCAL_CLOSE, von der Quelle bereinigt, nur Schluss, woechentlich im Lueckenlauf aktualisiert); sobald Marketstack sie liefert, wechseln sie zurueck.",
});
const DAY = 86400000;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const hash = (v) => sha(JSON.stringify(v));
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

/** companyKey der Xetra-Linie: Abweichungen in scripts/firecrawl/fiscal-company-keys.json (Schluessel = Katalog-Ticker). */
export function fiscalKeyFor(member, overrides = {}) {
  const ticker = member.xetra.mnemonic + ".DE";
  if (Object.prototype.hasOwnProperty.call(overrides, ticker)) return overrides[ticker];
  return ADMISSION_POLICY.mic + "_" + member.xetra.mnemonic;
}

/** Fiscal-Antwort -> Ergebnis in der Form von collect() (Beobachtungen mit raw/normalized/provenance), nur im Speicher.
 *  Die Antwort-Bindung nennt FISCAL_ENDPOINT, den Handelsplatz und das Symbol der Xetra-Linie. */
export function fiscalResult(body, { symbol, mic = ADMISSION_POLICY.mic, currency = ADMISSION_POLICY.currency, today }) {
  if (!body || typeof body !== "object") return { ok: false, reason: "FISCAL_EMPTY_RESPONSE" };
  const str = (k) => (typeof body[k] === "string" ? body[k] : null);
  const listing = { exchangeCode: str("exchangeCode"), operatingMic: str("operatingMic") || str("segmentMic"), status: str("tradingStatus"), currency: str("tradingCurrency") };
  if ((listing.operatingMic || listing.exchangeCode) !== mic || (listing.exchangeCode && listing.exchangeCode !== mic)) return { ok: false, reason: "FISCAL_LISTING_NOT_" + mic, listing };
  if (String(listing.status || "").toLowerCase() !== "active") return { ok: false, reason: "FISCAL_LISTING_NOT_ACTIVE", listing };
  const { bars, currency: cur } = fiscalBars(body);
  if (cur !== currency) return { ok: false, reason: "FISCAL_CURRENCY_NOT_" + currency, listing };
  const days = [...bars.keys()].filter((d) => !today || d <= today).sort();
  if (!days.length) return { ok: false, reason: "FISCAL_NO_HISTORY", listing };
  const rawSha256 = hash(body), id = "fiscal-" + rawSha256.slice(0, 16);
  const response = { id, sha256: rawSha256, status: 200, endpoint: FISCAL_ENDPOINT, params: { exchange: mic, symbols: symbol } };
  const observations = days.map((d) => {
    const close = bars.get(d), raw = { date: d, close, symbol, exchange: mic, price_currency: currency };
    const normalized = { tradingDate: d, providerTicker: symbol, providerExchange: mic, close, currency };
    return { raw, normalized, provenance: { rawSha256, normalizedSha256: hash(normalized), rawResponseId: id, responses: [response] } };
  });
  return { ok: true, complete: true, observations, responses: [{ sha256: rawSha256 }], listing };
}

/** Marketstack-Ablehnungen (HTTP 422) der juengsten Aufnahme je ISIN, hoechstens evidenceMaxAgeDays alt. */
export function marketstackRejections(manifest, now) {
  const a = manifest?.admission, out = new Map();
  if (!a || !Array.isArray(a.rejected) || typeof a.evaluatedAt !== "string") return out;
  if (Date.parse(now) - Date.parse(a.evaluatedAt) > POLICY.evidenceMaxAgeDays * DAY) return out;
  for (const r of a.rejected) if (typeof r?.reason === "string" && r.reason.includes(POLICY.providerErrorType) && r.isin) out.set(r.isin, { reason: r.reason, at: r.lastProbedAt ?? a.evaluatedAt, providerSymbol: r.providerSymbol ?? null });
  return out;
}

/** Fehlende Indexmitglieder (nur Index-Umfang), ohne Fiscal-Bedingung: Eingabe der Marketstack-Aufnahme im Workflow. */
export function missingIndexMembers(members, catalog) {
  const { candidates } = admissionCandidates(members, catalog, {});
  return candidates.filter((c) => POLICY.scopes.includes(c.member.scope ?? SCOPES.INDEX)).map((c) => c.member.isin);
}

/** Aufnahme-Kandidaten: fehlende Indexmitglieder mit frischer Marketstack-422-Ablehnung. */
export function fiscalAdmissionCandidates({ members, catalog, manifest, now, isins = null, overrides = {} }) {
  const { candidates, skipped } = admissionCandidates(members, catalog, { isins });
  const rejections = marketstackRejections(manifest, now), out = [], refused = [...skipped];
  for (const c of candidates) {
    const m = c.member, reject = (reason) => refused.push({ isin: m.isin, name: m.name, indexes: m.indexes, reason });
    if (!POLICY.scopes.includes(m.scope ?? SCOPES.INDEX)) { reject("FISCAL_SOURCE_ONLY_FOR_INDEX_MEMBERS"); continue; }
    const ev = rejections.get(m.isin);
    if (!ev) { reject("NO_RECENT_MARKETSTACK_REJECTION"); continue; }
    const companyKey = fiscalKeyFor(m, overrides);
    if (!companyKey) { reject("FISCAL_KEY_DISABLED"); continue; }
    out.push({ ...c, companyKey, marketstackRejection: ev });
  }
  return { candidates: out, skipped: refused };
}

/** Fiscal-Titel des Katalogs fuer den Wochenlauf (Koordinaten aus der Mitgliederdatei, wie bei der Aufnahme). */
export function fiscalRefreshCandidates({ members, catalog, overrides = {}, isins = null }) {
  const byIsin = new Map(members.members.map((m) => [m.isin, m])), out = [], skipped = [];
  for (const s of catalog.securities.filter((x) => isFiscalCloseSource(x) && (!isins || isins.includes(x.isin)))) {
    const m = byIsin.get(s.isin), l = s.listings[0];
    if (!m || m.resolution !== "RESOLVED" || !m.xetra || !m.issuer) { skipped.push({ isin: s.isin, securityId: s.securityId, reason: "NOT_A_RESOLVED_MEMBER" }); continue; }
    const c = coordinates(m);
    if (c.securityId !== s.securityId || c.symbol !== l.providerSymbol) { skipped.push({ isin: s.isin, securityId: s.securityId, reason: "COORDINATES_CHANGED" }); continue; }
    out.push({ member: m, ...c, companyKey: l.discoverChart.quoteBasis.companyKey || fiscalKeyFor(m, overrides), lastDate: l.discoverChart.lastDate });
  }
  return { candidates: out, skipped };
}

/** Fiscal-Titel fuer die Marketstack-Pruefung (ISINs): bei jedem Aufnahme- und Refresh-Lauf alle (Owner 20.12.2026). */
export function dueForMarketstack(catalog) {
  return catalog.securities.filter(isFiscalCloseSource).map((s) => s.isin).sort();
}

const lastCompletedSession = (mic, now) => Calendar.sessions(mic, addDays(now.slice(0, 10), -14), now.slice(0, 10)).filter((x) => Date.parse(x.close) <= Date.parse(now)).map((x) => x.date).at(-1) || null;

/** Vorpruefung ohne Anbieter (wie europe-close-fill.mjs#preflight): der XETR-Eintrag des veroeffentlichten Kalenders muss
 *  an die geltenden Regeln gebunden sein, und die Veroeffentlichung muss das Freigabe-Tor ohne neue Titel bestehen.
 *  Sonst scheitert der Lauf erst nach dem Abruf (Credits ohne Commit). Nur Zaehlungen, keine Anfrage. */
export function fiscalPreflight({ baseline, members, now }) {
  const b = calendarBinding(baseline.calendar).get(ADMISSION_POLICY.mic);
  if (!b) return { abort: "PREFLIGHT_CALENDAR_ENTRY_MISSING", calendar: "CALENDAR_ENTRY_MISSING" };
  if (!b.ok) return { abort: "PREFLIGHT_" + b.reason, calendar: b.reason };
  const calendar = b.viaPublishedEntry ? "PUBLISHED_ENTRY_REPRODUCED" : "CURRENT";
  let m;
  try { m = mergeAdmission({ baseline, members, built: [], now, runSummary: { requests: 0, reservedCredits: 0 } }); } catch (e) { m = { failure: String(e.message) }; }
  if (m.failure) return { abort: "PREFLIGHT_PUBLICATION_GATE:" + m.failure, calendar };
  return { abort: null, calendar };
}

/** Lauf. call(companyKey) -> {body}|{error}|{skipped}; ledger {used,budget,fatal}. Bericht nur mit Zaehlungen.
 *  Scheitert der Lauf, traegt der Fehler e.ledger (Zeit, Modus, Credits, Aufrufe, Grund) fuer --ledger-out. */
export async function run(opts) {
  const { ledger, now = new Date().toISOString(), mode } = opts;
  try { return await runSource(opts); }
  catch (e) {
    e.ledger = { at: now, mode: String(mode || ""), credits: ledger?.used || 0, calls: ledger?.calls || 0, failure: String(e.message).slice(0, 200) };
    throw e;
  }
}

/** Nachtrag der Credits eines gescheiterten Laufs in manifest.fiscalSource.creditsByMonth (Erzeuger, nur das Manifest).
 *  Je Lauf-Nummer hoechstens einmal (recordedFailedRuns); 0 Credits buchen nichts. */
export async function recordFailedRun({ root = ROOT, out, entry }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  if (!entry || !/^\d+$/.test(String(entry.runId || "")) || !Number.isSafeInteger(entry.credits) || entry.credits < 0 || !Number.isFinite(Date.parse(entry.at))) throw Error("INVALID_FAILED_RUN_ENTRY");
  const output = resolve(out);
  if (output.startsWith(resolve(root) + "/") && output !== resolve(root, OUT_REL)) throw Error("OWNED_OUTPUT_PATH_REQUIRED");
  const baseline = await loadBaseline(root, output), manifest = structuredClone(baseline.manifest);
  const fs = manifest.fiscalSource || (manifest.fiscalSource = { kind: "FISCAL_CLOSE_SOURCE", version: POLICY.version, provider: POLICY.provider });
  const recorded = fs.recordedFailedRuns || [];
  if (recorded.includes(String(entry.runId)) || !entry.credits) return { recorded: false, credits: entry.credits };
  const month = new Date(entry.at).toISOString().slice(0, 7);
  const row = { at: new Date(entry.at).toISOString(), mode: String(entry.mode || ""), credits: entry.credits, failed: true, runId: String(entry.runId), failure: String(entry.failure || "").slice(0, 200) };
  fs.creditsByMonth = { ...(fs.creditsByMonth || {}), [month]: ((fs.creditsByMonth || {})[month] || 0) + entry.credits };
  fs.recordedFailedRuns = [...recorded, row.runId];
  fs.runs = [...(fs.runs || []), row].sort((a, b) => a.at.localeCompare(b.at)).slice(-30);
  Isolation.verify(manifest, baseline.catalog, sha);
  const bytes = JSON.stringify(manifest) + "\n";
  if (bytes.includes("FIRECRAWL_API_KEY") || bytes.includes("/workspace/")) throw Error("PRIVATE_EVIDENCE_DISCLOSURE");
  await writeFile(join(output, "manifest.json"), bytes);
  return { recorded: true, month, credits: entry.credits, monthTotal: fs.creditsByMonth[month] };
}

async function runSource({ root = ROOT, out, mode, call, ledger, now = new Date().toISOString(), monthlyCap = POLICY.monthlyCap, isins = null, dryRun = false, membersPath, log = () => {} }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  if (!["admission", "refresh"].includes(mode)) throw Error("MODE_ADMISSION_OR_REFRESH");
  checkRights(root);
  const baseline = await loadBaseline(root, resolve(out));
  const membersBytes = await readFile(membersPath || join(root, MEMBERS_PATH)), members = JSON.parse(membersBytes);
  const overrides = existsSync(join(root, KEYS_REL)) ? (JSON.parse(readFileSync(join(root, KEYS_REL), "utf8")).keys || {}) : {};
  const today = now.slice(0, 10), month = today.slice(0, 7);
  const prev = baseline.manifest.fiscalSource || {}, titles = structuredClone(prev.titles || {}), creditsByMonth = { ...(prev.creditsByMonth || {}) };
  // Ergebnis der Marketstack-Pruefung aus der juengsten Aufnahme uebernehmen; gewechselte Titel vermerken.
  const adm = baseline.manifest.admission;
  for (const [id, t] of Object.entries(titles)) {
    const s = baseline.catalog.securities.find((x) => x.securityId === id);
    if (s && !isFiscalCloseSource(s) && t.status !== "SWITCHED_TO_MARKETSTACK") { titles[id] = { ...t, status: "SWITCHED_TO_MARKETSTACK", switchedAt: adm?.evaluatedAt ?? now }; continue; }
    if (!adm?.evaluatedAt || (t.marketstackCheckedAt && t.marketstackCheckedAt >= adm.evaluatedAt.slice(0, 10))) continue;
    const r = (adm.rejected || []).find((x) => x.isin === t.isin);
    if (r) titles[id] = { ...t, marketstackCheckedAt: adm.evaluatedAt.slice(0, 10), marketstackOutcome: r.reason };
  }
  // Gemeinsamer Monatsdeckel mit der Lueckenfuellung (europe-close-fill.mjs, manifest.fill.creditsByMonth).
  // Die einmalige Historie (admission, Owner 20.12.2026: erlaubt, solange der Hobby-Tarif laeuft) zaehlt nur gegen das
  // Lauf-Budget; der Wochenstand (refresh) haengt am gemeinsamen Monatsdeckel.
  const spentOwn = creditsByMonth[month] || 0, spent = spentOwn + (baseline.manifest.fill?.creditsByMonth?.[month] || 0);
  if (mode === "refresh") ledger.budget = Math.max(0, Math.min(ledger.budget, monthlyCap - spent));
  const pick = mode === "admission" ? fiscalAdmissionCandidates({ members, catalog: baseline.catalog, manifest: baseline.manifest, now, isins, overrides })
    : fiscalRefreshCandidates({ members, catalog: baseline.catalog, overrides, isins });
  const latest = lastCompletedSession(ADMISSION_POLICY.mic, now);
  const todo = mode === "refresh" ? pick.candidates.filter((c) => !latest || c.lastDate < latest) : pick.candidates;
  const report = { version: POLICY.version, now, mode, planned: todo.length, upToDate: pick.candidates.length - todo.length, budget: ledger.budget, monthSpentBefore: spent, fetched: 0,
    notFound: [], errors: [], skippedBudget: [], skipped: pick.skipped.map((x) => ({ isin: x.isin, reason: x.reason })), admitted: [], rejected: [], replaced: [] };
  // 0) Vorpruefung ohne Anbieter, nur wenn Credits anfallen wuerden (kein Abbruch, wenn alles aktuell ist).
  const pre = todo.length ? fiscalPreflight({ baseline, members, now }) : { abort: null, calendar: null };
  report.preflight = pre;
  if (pre.abort) throw Error(pre.abort);
  if (dryRun) { report.plan = todo.map((c) => ({ isin: c.member.isin, securityId: c.securityId, companyKey: c.companyKey })); return report; }
  const built = [];
  for (const c of todo) {
    if (ledger.fatal) break;
    if (ledger.used + 1 > ledger.budget) { report.skippedBudget.push(c.member.isin); continue; }
    const r = await call(c.companyKey);
    const rec = { ...(titles[c.securityId] || {}), isin: c.member.isin, companyKey: c.companyKey, fetchedAt: today };
    if (r.skipped) { report.skippedBudget.push(c.member.isin); continue; }
    if (r.error) {
      const nf = /not.?found/i.test(String(r.error.code) + " " + String(r.error.message));
      (nf ? report.notFound : report.errors).push({ isin: c.member.isin, companyKey: c.companyKey, code: r.error.code || r.error.status || null });
      if (titles[c.securityId]) titles[c.securityId] = { ...rec, status: nf ? "FISCAL_NOT_FOUND" : "FISCAL_ERROR" };
      continue;
    }
    report.fetched++;
    const result = fiscalResult(r.body, { symbol: c.symbol, today });
    // Der Beweis bindet den veroeffentlichten XETR-Kalendereintrag (wie admitPublication).
    const candidate = { ...c, calendarSha256: baseline.calendar.calendars[ADMISSION_POLICY.mic]?.sourceSha256, fiscal: { companyKey: c.companyKey, version: POLICY.version, listing: result.listing ?? null } };
    const b = buildSecurity({ candidate, result, now, calendarTo: baseline.calendar.calendars[ADMISSION_POLICY.mic]?.coverageTo, xetraSha256: members.xetraReference.sha256, asOf: members.asOf });
    if (!b.rejected && mode === "refresh") {
      b.refreshesFiscal = true;
      if (b.summary.lastDate < c.lastDate) b.rejected = { isin: c.member.isin, securityId: c.securityId, reason: "FISCAL_SERIES_WOULD_GO_BACK" };
    }
    if (b.rejected && mode === "refresh" && titles[c.securityId]) titles[c.securityId] = { ...rec, status: "HELD:" + b.rejected.reason };
    built.push(b.rejected ? { rejected: b.rejected } : b);
    log(`${c.member.isin} ${c.companyKey}: ${result.ok ? result.observations.length + " Fiscal-Tage" : result.reason}${b.rejected ? ", abgelehnt " + b.rejected.reason : ""}, Credits ${ledger.used}`);
  }
  creditsByMonth[month] = spentOwn + ledger.used;
  report.credits = ledger.used; report.fatal = ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null;
  // Nichts abgerufen und kein neuer Pruefstand: keine neue Veroeffentlichung (Feiertag, alles aktuell).
  if (!built.length && JSON.stringify(titles) === JSON.stringify(prev.titles || {}) && !ledger.used) { report.written = false; return report; }
  const calendarTo = baseline.calendar.calendars[ADMISSION_POLICY.mic]?.coverageTo; if (!calendarTo) throw Error("XETR_PUBLICATION_CALENDAR_REQUIRED");
  const merged = mergeAdmission({ baseline, members, built, now, runSummary: { requests: ledger.calls ?? ledger.used, reservedCredits: ledger.used } });
  if (merged.failure) throw Error(merged.failure);
  report.admitted = merged.admitted.map((b) => b.summary);
  report.rejected = merged.rejected.map((x) => ({ isin: x.isin, securityId: x.securityId, reason: x.reason, ...(x.reasonCodes ? { reasonCodes: x.reasonCodes } : {}), ...(x.admissionReasons ? { admissionReasons: x.admissionReasons } : {}) }));
  for (const b of merged.admitted) titles[b.security.securityId] = { ...(titles[b.security.securityId] || {}), isin: b.summary.isin, companyKey: b.summary.companyKey, status: "PUBLISHED", fetchedAt: today,
    firstDate: b.summary.firstDate, lastDate: b.summary.lastDate, observations: b.summary.observations, ...(mode === "admission" ? { admittedAt: now, marketstackCheckedAt: (pick.candidates.find((c) => c.member.isin === b.summary.isin)?.marketstackRejection.at || now).slice(0, 10), marketstackOutcome: pick.candidates.find((c) => c.member.isin === b.summary.isin)?.marketstackRejection.reason } : {}) };
  const runs = [...(prev.runs || []), { at: now, mode, planned: todo.length, fetched: report.fetched, credits: ledger.used, admitted: report.admitted.length, rejected: report.rejected.length, notFound: report.notFound.length, errors: report.errors.length }].slice(-30);
  const fiscalSource = { kind: "FISCAL_CLOSE_SOURCE", version: POLICY.version, provider: POLICY.provider, via: POLICY.via, rightsRef: POLICY.rightsRef, rule: POLICY.rule, priceBasis: POLICY.basis, quoteKind: POLICY.quoteKind,
    closeOnly: true, policy: { evidenceMaxAgeDays: POLICY.evidenceMaxAgeDays, monthlyCapSharedWith: "manifest.fill.creditsByMonth", monthlyCap, budgetHardCap: POLICY.budgetHardCap, update: "WEEKLY_IN_CLOSE_FILL_RUN", marketstackRecheck: "EVERY_ADMISSION_AND_REFRESH_RUN" },
    evaluatedAt: now, creditsByMonth, titles: Object.fromEntries(Object.entries(titles).sort(([a], [b]) => a.localeCompare(b))), runs };
  await writeAdmission({ root, out, baseline, baselineDir: resolve(out), merged, members, membersSha256: sha(membersBytes), now, recordAdmission: false, fiscalSource, universeSource: POLICY.version });
  report.written = true;
  return report;
}

export function markdown(r) {
  const L = [`# Europa: Fiscal-Preisweg (${r.mode}, ${r.now})`, "",
    `Credits: ${r.credits ?? 0} von ${r.budget} (Monat vorher ${r.monthSpentBefore})${r.fatal ? `, **Abbruch ${r.fatal}**` : ""}. Geplant ${r.planned}, schon aktuell ${r.upToDate}, abgerufen ${r.fetched}, nicht gefunden ${r.notFound.length}, Fehler ${r.errors.length}, wegen Budget offen ${r.skippedBudget.length}.`, "",
    `- Veröffentlicht: ${r.admitted.map((a) => `${a.securityId} (${a.isin}, ${a.firstDate}..${a.lastDate}, ${a.observations} Tage)`).join(", ") || "keine"}`,
    `- Abgelehnt: ${r.rejected.map((x) => `${x.isin} ${x.reason}${x.reasonCodes ? " " + x.reasonCodes.join(",") : ""}${x.admissionReasons ? " " + x.admissionReasons.join(",") : ""}`).join("; ") || "keine"}`,
    `- Nicht gefunden bei Fiscal: ${r.notFound.map((x) => `${x.isin} ${x.companyKey}`).join(", ") || "keine"}`,
    `- Nicht angefragt: ${r.skipped.map((x) => `${x.isin} ${x.reason}`).join("; ") || "keine"}`,
    "", "Nur Zählungen und Datumsangaben; keine Fiscal-Kurse oder Rohdaten (core/rights/fiscal-display.json)."];
  return L.join("\n") + "\n";
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

async function main() {
  const cmd = process.argv[2];
  const root = resolve(arg("root", ROOT)), out = resolve(arg("out", join(root, OUT_REL))), now = arg("now", new Date().toISOString());
  if (arg("record-failed")) {
    // Nachtrag der Credits eines gescheiterten Laufs (Datei von --ledger-out); fehlt die Datei, gab es nichts zu buchen.
    if (!existsSync(resolve(arg("record-failed")))) { console.log("Kein Credit-Nachtrag (keine Ledger-Datei)"); return; }
    const entry = { ...JSON.parse(readFileSync(resolve(arg("record-failed")), "utf8")), runId: arg("run-id") };
    const r = await recordFailedRun({ root, out, entry });
    console.log(r.recorded ? `Fiscal-Credits nachgetragen: ${r.credits} (Monat ${r.month} jetzt ${r.monthTotal})` : "Kein Credit-Nachtrag (schon gebucht oder 0 Credits)");
    return;
  }
  if (cmd === "missing" || cmd === "due-marketstack") {
    const baseline = await loadBaseline(root, out);
    const list = cmd === "missing" ? missingIndexMembers(JSON.parse(await readFile(join(root, MEMBERS_PATH), "utf8")), baseline.catalog)
      : dueForMarketstack(baseline.catalog);
    console.log(list.join(","));
    return;
  }
  if (!["admission", "refresh"].includes(cmd)) throw Error("Aufruf: europe-fiscal-close-source.mjs admission|refresh|missing|due-marketstack");
  const budget = Number(arg("budget", "10"));
  if (!(budget > 0 && budget <= POLICY.budgetHardCap)) throw Error(`--budget zwischen 1 und ${POLICY.budgetHardCap}`);
  const monthlyCap = Number(arg("monthly-cap", String(POLICY.monthlyCap)));
  const isins = arg("isins") ? arg("isins").split(/[\s,]+/).filter(Boolean) : null;
  const dryRun = process.argv.includes("--dry-run");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 6500) };
  let call = async () => ({ error: { code: "NO_KEY" } });
  if (!dryRun) {
    const key = process.env.FIRECRAWL_API_KEY;
    if (!key) throw Error("FIRECRAWL_API_KEY fehlt");
    const { callFiscal } = await import("./fiscal-sample-test.mjs");
    call = async (companyKey) => {
      const opts = { companyKey, startDate: "1990-01-01", endDate: now.slice(0, 10) };
      let r = await callFiscal(key, "prices/daily", opts, ledger);
      if (r.error && r.error.status === 429 && !ledger.fatal) { await new Promise((ok) => setTimeout(ok, 30000)); r = await callFiscal(key, "prices/daily", opts, ledger); }
      return r;
    };
  }
  let rep;
  try { rep = await run({ root, out, mode: cmd, call, ledger, now, monthlyCap, isins, dryRun, log: (s) => console.log(s) }); }
  catch (e) {
    if (e.ledger && arg("ledger-out") && e.ledger.credits > 0) await writeFile(resolve(arg("ledger-out")), JSON.stringify(e.ledger) + "\n");
    if (e.ledger) console.error(`Abbruch nach ${e.ledger.credits} Credits: ${e.ledger.failure}`);
    throw e;
  }
  if (dryRun) {
    console.log(`Plan: ${rep.planned} Titel (schon aktuell ${rep.upToDate}), hoechstens ${Math.min(rep.planned, rep.budget)} Credits (Budget ${rep.budget}, Monat bisher ${rep.monthSpentBefore}).`);
    if (rep.preflight.calendar) console.log(`Vorpruefung ohne Anbieter: bestanden (XETR-Kalender ${rep.preflight.calendar}).`);
    for (const t of rep.plan) console.log(`  ${t.isin} ${t.securityId} ${t.companyKey}`);
    for (const t of rep.skipped) console.log(`  nicht angefragt: ${t.isin} ${t.reason}`);
    return;
  }
  const md = markdown(rep);
  if (arg("report")) await writeFile(resolve(arg("report")), md);
  console.log(md);
  if (ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
