#!/usr/bin/env node
/* Rueckverlaengerung der europaeischen Schlusskursreihen aus Fiscal.ai (Firecrawl Alexandria).
 *
 * Marketstack beginnt bei manchen Titeln spaet (Anbieterbeginn, z. B. London ab 27.10.2023, einzelne Titel erst 2026).
 * Ihre lange Reihe (discover/data/europe/series-long) ist dann fuer Quant (253 Schluesse), Technical (300 Tage) oder
 * Elliott (160 Wochen) zu kurz (INSUFFICIENT_HISTORY). Fiscal.ai hat fuer viele dieser Titel Jahrzehnte. Dieser Erzeuger
 * setzt aeltere Fiscal-Schluesse VOR den ersten veroeffentlichten Schluss - nie dazwischen, nie danach:
 *
 *   verlaengert(d) = Fiscal(d) * r,  r = Marketstack/Fiscal am ersten veroeffentlichten Tag (Naht)
 *
 * Fiscal ist von der Quelle bereinigt (Dividenden, Kapitalmassnahmen); das Verhaeltnis an der Naht bringt die Werte auf
 * die Skala der veroeffentlichten Reihe (wie die Lueckenfuellung, europe-close-fill.mjs). Spaetere Splits stehen weiter
 * in corporateActions und wirken ueber core/europe-price-adjustment.js auf die ganze Reihe (ADR-002).
 * Verweigert wird (Titel bleibt unveraendert, Grund wird gezaehlt und gemeldet):
 *   - Fiscal hat den Nahttag nicht (ANCHOR_MISSING_IN_FISCAL), andere Waehrung (CURRENCY_MISMATCH),
 *   - Ueberlappung: an den ersten RULES.seamOverlap echten Marketstack-Tagen weicht das Verhaeltnis mehr als 2 % vom
 *     Nahtverhaeltnis ab oder es gibt zu wenige gemeinsame Tage (SEAM_RATIO_UNSTABLE, SEAM_OVERLAP_TOO_SHORT),
 *   - Sprung an der Naht (Faktor ueber 1,8 oder Split-Signatur, price-jumps.js) oder Schritt ueber 50 % (SEAM_PRICE_JUMP),
 *   - Titel mit Identitaets-Quarantaene, Fiscal-Preisweg-Titel, gesperrte Titel.
 * Innerhalb der Verlaengerung: ein Loch ueber RULES.maxHoleSessions Sitzungen oder ein Sprung beendet sie (nur das
 * juengere Stueck bleibt). Fehlende Tage werden nie erfunden; ein Loch beginnt ein neues Segment.
 * Laenge: bis die Reihe RULES.targetSessions Regelkalender-Sitzungen umfasst (rund 10 Jahre), nie ueber Fiscals Beginn.
 *
 * Kennzeichnung: die neuen Tage stehen in provenance.fill.dates (closeOnly, wie gefuellte Tage: kein Hoch/Tief, von der
 * Ableitung der Kapitalmassnahmen ausgenommen) und im Block provenance.fill.extension (Art, Herkunft, von/bis, Naht).
 * Die Lueckenlaeufe behandeln Loecher vor extension.to nicht als Marketstack-Quellluecken (extensionEnd).
 * Veroeffentlichte Schluesse bleiben byte-gleich (assertOnlyAdded); Beweiskette, Anzeigefenster und Freigabe-Tore baut
 * mergeFill (europe-close-fill.mjs) mit extensionWindow neu.
 *
 * Auswahl: nur Titel, fuer die Quant, Technical oder Elliott heute INSUFFICIENT_HISTORY melden (dieselben Regeln:
 * core/europe-analysis-input.js, quant/engines/europe-quant.js). Ohne Credit uebersprungen: Fiscal kennt den Titel nicht
 * oder hat laut letztem Lueckenlauf nicht mehr Tage als die Reihe (manifest.fill.titles.fiscalDays).
 * Vorpruefung ohne Anbieter (wie die Lueckenfuellung): Kalenderbindung, Anzeigefenster und eine Probeverlaengerung im
 * Speicher durch alle Freigabe-Tore; scheitert sie, gibt es keinen Abruf.
 *
 * Credits: 1 je Titel (prices/daily, ganze Historie). Lauf-Obergrenze --budget (hart RULES.budgetHardCap = 100),
 * gemeinsamer Monatsdeckel mit Lueckenfuellung und Fiscal-Preisweg (manifest.fill.creditsByMonth + manifest.fiscalSource
 * .creditsByMonth <= --monthly-cap); die Credits werden in manifest.fill.creditsByMonth gebucht. Ein Titel wird ganz
 * oder gar nicht abgerufen (nichts halb geholt). Ein Lauf, der nach Abrufen scheitert, schreibt seine Credits mit
 * --ledger-out; der Workflow bucht sie mit europe-close-fill.mjs --record-failed nach.
 *
 * LIZENZ (core/rights/fiscal-display.json): Fiscal-Antworten bleiben im Speicher; committet wird nur die Anzeige-Reihe,
 * Bericht und Manifest enthalten nur Zaehlungen und Datumsangaben, kein Actions-Artefakt.
 *
 *   node scripts/firecrawl/europe-close-extend.mjs --dry-run [--tickers=TIT.MI,LPK.DE]
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-close-extend.mjs --budget=100 --monthly-cap=N --report=DATEI --ledger-out=DATEI
 * Optionen: --out=DIR (Standard discover/data/europe), --root=DIR, --now=ISO
 */
import { readFileSync, existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBaseline, isFiscalCloseSource } from "../marketstack/europe-discover-refresh.mjs";
import { companyKeyOf, checkRights, KEYS_REL } from "./europe-fundamentals.mjs";
import { fiscalBars, mergeFill, writeFill, calendarBinding, titleBlocker, RULES as FILL_RULES } from "./europe-close-fill.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Calendar = require("../../core/europe-exchange-calendar.js");
const EAI = require("../../core/europe-analysis-input.js");
const Quant = require("../../quant/engines/europe-quant.js");
const PriceJumps = require("../../quant/engines/technical/price-jumps.js");

export const VERSION = "europe-close-extend-1";
export const OUT_REL = "discover/data/europe";
export const RULES = Object.freeze({
  targetSessions: 2600, seamOverlap: 10, minSeamOverlap: 5, maxSeamRatioSpread: FILL_RULES.maxRatioJump,
  maxHoleSessions: 5, maxStep: FILL_RULES.maxFilledStep, jumpFactor: 1.8, minNewSessions: 5,
  budgetHardCap: 100, minFreeCredits: 1000, retryDays: 90,
});
const DAY = 86400000;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const hash = (v) => sha(JSON.stringify(v));
const EMPTY_IDENTITY = hash([]);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const round = (x) => Number(x.toFixed(x < 1 ? 6 : 4));
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };

/* ------------------------------------------------------------------ Bedarf */
/** Welche Analyse meldet heute „zu kurze Historie“? Dieselben Regeln wie Quant, Technical und Elliott. */
export function historyNeed(long, securityId) {
  const w = EAI.weekly(long, { securityId }), d = EAI.daily(long, { securityId });
  return { quant: long.points.length < Quant.RULES.MIN_OBSERVATIONS, technical: d.reason === "INSUFFICIENT_HISTORY", elliott: w.reason === "INSUFFICIENT_HISTORY" };
}
const anyNeed = (n) => n.quant || n.technical || n.elliott;

/** Titel fuer die Rueckverlaengerung. skipped: Grund je Titel (ohne Credit). */
export function selectExtension({ catalog, long, fill = {}, overrides = {}, tickers = null, today }) {
  const todo = [], skipped = new Map(), ext = fill.extension?.titles || {}, gap = fill.titles || {};
  for (const sec of catalog.securities) {
    const l = sec.listings[0], id = sec.securityId;
    if (tickers && !tickers.includes(sec.ticker) && !tickers.includes(l.ticker)) continue;
    const series = long.get(id);
    if (!series?.points?.length) continue;
    const need = historyNeed(series, id);
    if (!tickers && !anyNeed(need)) continue;
    const skip = (why) => skipped.set(id, why);
    if (l.discoverPublication?.status === "BLOCKED") { skip("BLOCKED"); continue; }
    if (isFiscalCloseSource(sec)) { skip("FISCAL_SOURCE"); continue; }
    if (l.discoverDisplay?.ranges?.["1Y"]?.identityQuarantineDatesSha256 !== EMPTY_IDENTITY) { skip("IDENTITY_PROTECTED"); continue; }
    const companyKey = companyKeyOf(sec, overrides);
    if (!companyKey) { skip("NO_COMPANY_KEY"); continue; }
    const g = gap[id];
    if (g && g.companyKey === companyKey && g.status === "FISCAL_NOT_FOUND") { skip("FISCAL_NOT_FOUND"); continue; }
    if (g && g.companyKey === companyKey && g.status === "CURRENCY_MISMATCH") { skip("CURRENCY_MISMATCH"); continue; }
    if (g && g.companyKey === companyKey && Number.isFinite(g.fiscalDays) && g.fiscalDays < series.points.length + RULES.minNewSessions) { skip("FISCAL_NO_OLDER_HISTORY"); continue; }
    const prev = ext[id];
    if (!tickers && prev && prev.companyKey === companyKey && addDays(prev.checkedAt, RULES.retryDays) > today) { skip("ALREADY_CHECKED"); continue; }
    todo.push({ securityId: id, ticker: sec.ticker, mic: l.mic, currency: l.currency, companyKey, points: series.points.length, need });
  }
  return { todo: todo.sort((a, b) => a.points - b.points || a.ticker.localeCompare(b.ticker)), skipped };
}

/* ------------------------------------------------------------------ Verlaengerung (rein) */
/** Sprungtage einer Folge [Datum, Schluss]: Faktor ueber RULES.jumpFactor oder Split-Signatur (price-jumps.js). */
export function jumpDates(seq) {
  const out = new Set();
  for (let i = 1; i < seq.length; i++) { const r = seq[i][1] / seq[i - 1][1]; if (r > RULES.jumpFactor || r < 1 / RULES.jumpFactor) out.add(seq[i][0]); }
  if (typeof PriceJumps.all === "function") for (const j of PriceJumps.all({ timestamps: seq.map((p) => p[0]), close: seq.map((p) => p[1]), volume: null }, []) || []) out.add(j.date);
  return [...out].sort();
}

/** Plan einer Rueckverlaengerung. fiscal: Map Datum -> Fiscal-Schluss (nur im Speicher).
 *  Ergebnis: {refused} oder {points, segments, extendedDates, filledDates, anchorDate, seam, stoppedBy}. */
export function planExtension({ long, mic, fiscal, target = RULES.targetSessions }) {
  const first = long.points[0], last = long.points.at(-1), fillSet = new Set(long.provenance?.fill?.dates || []);
  const fa = fiscal.get(first[0]);
  if (!(fa > 0)) return { refused: "ANCHOR_MISSING_IN_FISCAL" };
  if (fillSet.has(first[0])) return { refused: "ANCHOR_NOT_PROVIDER_CLOSE" };
  const r = first[1] / fa;
  // Ueberlappung: das Verhaeltnis muss an den ersten echten Marketstack-Tagen stabil sein (gleiche Regel wie RATIO_JUMP).
  let checked = 0, spread = 0;
  for (const p of long.points.filter((x) => !fillSet.has(x[0])).slice(0, RULES.seamOverlap)) {
    const f = fiscal.get(p[0]); if (!(f > 0)) continue;
    checked++; spread = Math.max(spread, Math.abs(p[1] / f / r - 1));
  }
  if (checked < RULES.minSeamOverlap) return { refused: "SEAM_OVERLAP_TOO_SHORT" };
  if (spread > RULES.maxSeamRatioSpread) return { refused: "SEAM_RATIO_UNSTABLE" };
  const older = [...fiscal.keys()].filter((d) => d < first[0]).sort();
  if (!older.length) return { refused: "FISCAL_NO_OLDER_HISTORY" };
  const have = Calendar.sessions(mic, first[0], last[0]).length, room = target - have;
  if (room < RULES.minNewSessions) return { refused: "LONG_ENOUGH" };
  const sessions = Calendar.sessions(mic, older[0], addDays(first[0], -1)).map((x) => x.date).filter((d) => d < first[0]);
  let added = [], hole = 0, walked = 0, stoppedBy = "FISCAL_START";
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (walked >= room) { stoppedBy = "TARGET"; break; }
    walked++;
    const d = sessions[i], f = fiscal.get(d);
    if (f > 0) { added.unshift([d, round(f * r)]); hole = 0; }
    else if (++hole > RULES.maxHoleSessions) { stoppedBy = "HOLE"; break; }
  }
  // Sprung: an der Naht verweigert, in der Verlaengerung nur das juengere Stueck behalten.
  const seamStep = added.length ? first[1] / added.at(-1)[1] : 1;
  const jumps = jumpDates([...added, first]);
  if (jumps.includes(first[0]) || seamStep > RULES.maxStep || seamStep < 1 / RULES.maxStep) return { refused: "SEAM_PRICE_JUMP" };
  if (jumps.length) { const cut = jumps.at(-1); added = added.filter((p) => p[0] >= cut); stoppedBy = "JUMP"; }
  for (let i = 1; i < added.length; i++) { const s = added[i][1] / added[i - 1][1]; if (s > RULES.maxStep || s < 1 / RULES.maxStep) { added = added.slice(i); stoppedBy = "JUMP"; i = 0; } }
  if (added.length < RULES.minNewSessions) return { refused: "FISCAL_NO_OLDER_HISTORY" };
  // Segmente: ein fehlender Tag beginnt ein neues Segment; ohne Loch an der Naht setzt die Verlaengerung das erste Segment fort.
  const idx = new Map(Calendar.sessions(mic, added[0][0], first[0]).map((x, i) => [x.date, i]));
  const segs = [];
  for (const p of added) { const prev = segs.at(-1)?.at(-1); if (!prev || idx.get(p[0]) - idx.get(prev[0]) > 1) segs.push([]); segs.at(-1).push(p); }
  const contiguous = idx.get(first[0]) - idx.get(added.at(-1)[0]) === 1;
  const segments = contiguous ? [...segs.slice(0, -1), [...segs.at(-1), ...long.segments[0]], ...long.segments.slice(1)] : [...segs, ...long.segments];
  const extendedDates = added.map((p) => p[0]);
  return { points: [...added, ...long.points], segments, extendedDates, filledDates: extendedDates, anchorDate: first[0],
    seam: { spread: Math.round(spread * 1e5) / 1e5, checked, contiguous }, stoppedBy, holes: segs.length - 1 };
}

/** Probe ohne Anbieter: Verlaengerung um hoechstens 260 Sitzungen mit synthetischen Werten nahe dem Nahtschluss
 *  (nie geschrieben). Prueft die Beweiskette und die Freigabe-Tore, nicht die Kurse. */
export function probeExtension(long, mic) {
  const first = long.points[0], from = addDays(first[0], -400), fiscal = new Map(long.points.map((p) => [p[0], p[1]]));
  Calendar.sessions(mic, from, addDays(first[0], -1)).forEach((x, i) => { if (x.date < first[0]) fiscal.set(x.date, first[1] * (1 + 0.002 * Math.sin(i))); });
  const have = Calendar.sessions(mic, first[0], long.points.at(-1)[0]).length;
  return planExtension({ long, mic, fiscal, target: Math.min(RULES.targetSessions, have + 260) });
}

/* ------------------------------------------------------------------ Kennzeichnung */
export const EXTENSION_SOURCE = Object.freeze({
  proofKey: "extension",
  meta: (now) => ({ kind: "FISCAL_CLOSE_BACK_EXTENSION", version: VERSION, provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", method: "RATIO_ANCHORED_ADJUSTED_CLOSE", closeOnly: true, evaluatedAt: now }),
  evidence: (plan) => ({ version: VERSION, provider: "FISCAL_AI", companyKey: plan.companyKey, fiscalResponseSha256: plan.fiscalResponseSha256, extendedDatesSha256: hash(plan.extendedDates), anchorDate: plan.anchorDate, rules: RULES }),
  // Ein frueherer Lueckenfuell-Eintrag bleibt; die neuen Tage stehen zusaetzlich in dates (closeOnly).
  provFill: (old, dates, plan, points, meta) => {
    const keep = new Set(points.map((p) => p[0])), inFile = plan.extendedDates.filter((d) => keep.has(d));
    return { ...(old || { closeOnly: true }), rightsRef: "core/rights/fiscal-display.json", dates,
      ...(inFile.length ? { extension: { ...meta, from: inFile[0], to: plan.extendedDates.at(-1), sessions: inFile.length, anchorDate: plan.anchorDate, seamRatioSpread: plan.seam.spread } } : {}) };
  },
});

/* ------------------------------------------------------------------ Vorpruefung */
export function preflightExtension({ baseline, todo, now }) {
  const binding = calendarBinding(baseline.calendar), calendarSha = new Map([...binding].filter(([, b]) => b.ok).map(([mic, b]) => [mic, b.sha]));
  const bySec = new Map(baseline.catalog.securities.map((s) => [s.securityId, s])), skipped = new Map();
  for (const t of todo) {
    const why = titleBlocker(bySec.get(t.securityId), baseline.series.get(t.securityId), baseline.long.get(t.securityId), binding);
    if (why) skipped.set(t.securityId, why);
  }
  const gate = (fills) => { try { return mergeFill({ baseline, fills, now, calendarSha, source: EXTENSION_SOURCE }); } catch (e) { return { failure: String(e.message), failed: new Map(), harmed: [] }; } };
  const bare = gate(new Map());
  if (bare.failure) return { abort: "PREFLIGHT_PUBLICATION_GATE:" + bare.failure, skipped, calendarSha };
  const probes = new Map();
  for (const t of todo) {
    if (skipped.has(t.securityId)) continue;
    const plan = probeExtension(baseline.long.get(t.securityId), t.mic);
    if (plan.refused) { skipped.set(t.securityId, "PREFLIGHT_PROBE_" + plan.refused); continue; }
    probes.set(t.securityId, { ...plan, companyKey: t.companyKey, fiscalResponseSha256: hash(["PREFLIGHT_PROBE"]) });
  }
  for (let round = 0; round < 3; round++) {
    const m = gate(probes);
    for (const [id, why] of m.failed) { skipped.set(id, "PREFLIGHT_EXTENSION_REJECTED:" + why); probes.delete(id); }
    for (const h of m.harmed) { skipped.set(h.securityId, "PREFLIGHT_WOULD_BLOCK:" + h.reasons.join("+")); probes.delete(h.securityId); }
    if (m.failure) return { abort: "PREFLIGHT_PUBLICATION_GATE:" + m.failure, skipped, calendarSha };
    if (!m.failed.size && !m.harmed.length) break;
    if (round === 2) return { abort: "PREFLIGHT_NOT_STABLE", skipped, calendarSha };
  }
  return { abort: null, skipped, calendarSha, probed: probes.size };
}

/** Zaehlung „zu kurze Historie“ je Analyse ueber alle freigegebenen Titel (vorher/nachher, nur Zahlen). */
export function needCounts(baseline, longFiles = new Map()) {
  const c = { quant: 0, technical: 0, elliott: 0 };
  for (const s of baseline.catalog.securities) {
    if (s.listings[0].discoverPublication?.status === "BLOCKED") continue;
    const n = historyNeed(longFiles.get(s.securityId) || baseline.long.get(s.securityId), s.securityId);
    for (const k of Object.keys(c)) if (n[k]) c[k]++;
  }
  return c;
}

/* ------------------------------------------------------------------ Lauf */
export async function run(opts) {
  const { ledger, now = new Date().toISOString() } = opts;
  try { return await runExtend(opts); }
  catch (e) { e.ledger = { at: now, mode: "rueckverlaengerung", credits: ledger?.used || 0, calls: ledger?.calls || 0, failure: String(e.message).slice(0, 200) }; throw e; }
}
async function runExtend({ root = ROOT, out, call, ledger, tickers = null, now = new Date().toISOString(), monthlyCap, dryRun = false, log = () => {}, baseline: given = null }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  if (!Number.isFinite(monthlyCap)) throw Error("MONTHLY_CAP_REQUIRED");
  checkRights(root);
  const baseline = given ?? await loadBaseline(root, resolve(out));
  const today = now.slice(0, 10), month = today.slice(0, 7), prevFill = baseline.manifest.fill || {};
  const overrides = existsSync(join(root, KEYS_REL)) ? (JSON.parse(readFileSync(join(root, KEYS_REL), "utf8")).keys || {}) : {};
  const creditsByMonth = { ...(prevFill.creditsByMonth || {}) };
  const spentOwn = creditsByMonth[month] || 0, spent = spentOwn + (baseline.manifest.fiscalSource?.creditsByMonth?.[month] || 0);
  ledger.budget = Math.max(0, Math.min(ledger.budget, RULES.budgetHardCap, monthlyCap - spent));
  const sel = selectExtension({ catalog: baseline.catalog, long: baseline.long, fill: prevFill, overrides, tickers, today });
  const pre = preflightExtension({ baseline, todo: sel.todo, now });
  const todo = sel.todo.filter((t) => !pre.skipped.has(t.securityId));
  const countBy = (m) => [...m.values()].reduce((o, r) => bump(o, r.split(":")[0]), {});
  const report = { version: VERSION, now, tickers, selected: sel.todo.length, planned: todo.length, budget: ledger.budget, monthSpentBefore: spent, skipped: countBy(sel.skipped),
    preflight: { skipped: countBy(pre.skipped), probed: pre.probed ?? 0, abort: pre.abort }, needBefore: needCounts(baseline), fetched: 0, notFound: 0, errors: 0, openBudget: [],
    extended: 0, sessionsAdded: 0, refused: {}, rejected: {}, stoppedBy: {}, rows: [] };
  if (pre.abort) throw Error(pre.abort);
  report.plan = todo.map((t) => ({ ticker: t.ticker, companyKey: t.companyKey, points: t.points, need: Object.keys(t.need).filter((k) => t.need[k]) }));
  if (dryRun) return report;
  const state = structuredClone(prevFill.extension?.titles || {});
  const fills = new Map();
  for (const t of todo) {
    if (ledger.fatal) { report.openBudget.push(t.ticker); continue; }
    if (ledger.used + 1 > ledger.budget) { report.openBudget.push(t.ticker); continue; }
    const r = await call(t.companyKey);
    if (r.skipped) { report.openBudget.push(t.ticker); continue; }
    const rec = { companyKey: t.companyKey, checkedAt: today };
    if (r.error) {
      const nf = /not.?found/i.test(String(r.error.code) + " " + String(r.error.message));
      if (nf) report.notFound++; else report.errors++;
      state[t.securityId] = { ...rec, status: nf ? "FISCAL_NOT_FOUND" : "FISCAL_ERROR" };
      continue;
    }
    report.fetched++;
    const f = fiscalBars(r.body);
    log(`${t.ticker} ${t.companyKey}: ${f.bars.size} Fiscal-Tage, Credits ${ledger.used}`);
    if (f.currency && f.currency !== t.currency) { bump(report.refused, "CURRENCY_MISMATCH"); state[t.securityId] = { ...rec, status: "CURRENCY_MISMATCH", fiscalDays: f.bars.size }; continue; }
    const plan = planExtension({ long: baseline.long.get(t.securityId), mic: t.mic, fiscal: f.bars });
    if (plan.refused) { bump(report.refused, plan.refused); state[t.securityId] = { ...rec, status: plan.refused, fiscalDays: f.bars.size }; continue; }
    plan.companyKey = t.companyKey; plan.fiscalResponseSha256 = hash(r.body);
    fills.set(t.securityId, plan);
    state[t.securityId] = { ...rec, status: "PLANNED", fiscalDays: f.bars.size };
  }
  // Merge, Beweiskette, Freigabe; ein Titel, der scheitert oder gesperrt wuerde, bleibt unveraendert (nur das Ganze bricht ab).
  let merged;
  for (let round = 0; ; round++) {
    merged = mergeFill({ baseline, fills, now, calendarSha: pre.calendarSha, source: EXTENSION_SOURCE });
    const drop = [...[...merged.failed].map(([id, why]) => [id, "EXTENSION_REJECTED:" + why]), ...merged.harmed.map((h) => [h.securityId, "EXTENSION_WOULD_BLOCK"])];
    for (const [id, why] of drop) { fills.delete(id); bump(report.rejected, why.split(":").slice(0, 2).join(":")); state[id] = { ...(state[id] || {}), status: why }; }
    if (merged.failure) throw Error(merged.failure);
    if (!drop.length) break;
    if (round >= 2) throw Error("EXTENSION_MERGE_NOT_STABLE");
  }
  const bySec = new Map(baseline.catalog.securities.map((s) => [s.securityId, s]));
  for (const [id, plan] of fills) {
    const before = historyNeed(baseline.long.get(id), id), after = historyNeed(merged.files.long.get(id), id);
    state[id] = { ...state[id], status: "EXTENDED", from: plan.extendedDates[0], to: plan.extendedDates.at(-1), sessions: plan.extendedDates.length, stoppedBy: plan.stoppedBy, holes: plan.holes, seamRatioSpread: plan.seam.spread };
    bump(report.stoppedBy, plan.stoppedBy);
    report.rows.push({ ticker: bySec.get(id).ticker, from: plan.extendedDates[0], sessions: plan.extendedDates.length, stoppedBy: plan.stoppedBy,
      fixed: Object.keys(before).filter((k) => before[k] && !after[k]), stillShort: Object.keys(after).filter((k) => after[k]) });
  }
  report.extended = fills.size;
  report.sessionsAdded = [...fills.values()].reduce((n, p) => n + p.extendedDates.length, 0);
  report.needAfter = needCounts(baseline, merged.files.long);
  report.credits = ledger.used; report.fatal = ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null;
  creditsByMonth[month] = spentOwn + ledger.used;
  const row = { at: now, mode: "rueckverlaengerung", planned: todo.length, fetched: report.fetched, credits: ledger.used, titlesExtended: report.extended, sessionsAdded: report.sessionsAdded, refused: report.refused, rejected: report.rejected, notFound: report.notFound, errors: report.errors };
  const fillState = { ...prevFill, creditsByMonth, runs: [...(prevFill.runs || []), row].sort((a, b) => a.at.localeCompare(b.at)).slice(-20),
    extension: { kind: "FISCAL_CLOSE_BACK_EXTENSION", version: VERSION, provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", rightsRef: "core/rights/fiscal-display.json", method: "RATIO_ANCHORED_ADJUSTED_CLOSE", closeOnly: true,
      rules: RULES, evaluatedAt: now, titles: Object.fromEntries(Object.entries(state).sort(([a], [b]) => a.localeCompare(b))) } };
  const harmed = merged.newlyBlocked.filter((id) => fills.has(id));
  if (harmed.length) throw Error("EXTENSION_WOULD_BLOCK:" + harmed.slice(0, 5).join(","));
  await writeFill({ root, out, baseline, merged, fillState, now });
  return report;
}

export function markdown(r) {
  const n = (o) => Object.entries(o || {}).map(([k, v]) => `${k} ${v}`).join(", ") || "keine";
  const L = [`# Europa-Rückverlängerung aus Fiscal.ai (${r.now})`, "",
    `Credits: ${r.credits ?? 0} von ${r.budget} (Monat vorher ${r.monthSpentBefore})${r.fatal ? `, **Abbruch ${r.fatal}**` : ""}.`,
    `Ausgewählt ${r.selected}, geplant ${r.planned}, abgerufen ${r.fetched}, nicht gefunden ${r.notFound}, Fehler ${r.errors}, wegen Budget offen ${r.openBudget.length}${r.openBudget.length ? ` (${r.openBudget.join(", ")})` : ""}.`, "",
    `- Titel verlängert: **${r.extended}**, Sitzungen ergänzt: **${r.sessionsAdded}** (Ende: ${n(r.stoppedBy)})`,
    `- Ohne Credit übersprungen: ${n(r.skipped)}; Vorprüfung: ${n(r.preflight.skipped)}`,
    `- Nach dem Abruf verweigert (Naht, Währung, Sprung): ${n(r.refused)}; beim Neubau verworfen: ${n(r.rejected)}`,
    `- Zu kurze Historie vorher → nachher: Quant ${r.needBefore.quant} → ${r.needAfter?.quant ?? "–"}, Technical ${r.needBefore.technical} → ${r.needAfter?.technical ?? "–"}, Elliott ${r.needBefore.elliott} → ${r.needAfter?.elliott ?? "–"}`,
    ...(r.rows || []).map((x) => `  - ${x.ticker}: ab ${x.from}, ${x.sessions} Sitzungen (${x.stoppedBy}); behoben: ${x.fixed.join(", ") || "–"}; weiter kurz: ${x.stillShort.join(", ") || "–"}`),
    "", "Nur Zählungen und Datumsangaben; keine Fiscal-Kurse oder Rohdaten im Bericht (core/rights/fiscal-display.json)."];
  return L.join("\n") + "\n";
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

async function main() {
  const root = resolve(arg("root", ROOT));
  const out = resolve(arg("out", join(root, OUT_REL)));
  const tickers = arg("tickers") ? arg("tickers").split(",").map((x) => x.trim()).filter(Boolean) : null;
  const budget = Number(arg("budget", "100"));
  if (!(budget > 0 && budget <= RULES.budgetHardCap)) throw Error(`--budget zwischen 1 und ${RULES.budgetHardCap}`);
  const monthlyCap = Number(arg("monthly-cap"));
  if (!(monthlyCap > 0)) throw Error("--monthly-cap=N erforderlich (gemeinsamer Monatsdeckel)");
  const now = arg("now", new Date().toISOString());
  const dryRun = process.argv.includes("--dry-run");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 1100) };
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
  try { rep = await run({ root, out, call, ledger, tickers, now, monthlyCap, dryRun, log: (s) => console.log(s) }); }
  catch (e) {
    if (e.ledger && arg("ledger-out") && e.ledger.credits > 0) await writeFile(resolve(arg("ledger-out")), JSON.stringify(e.ledger) + "\n");
    if (e.ledger) console.error(`Abbruch nach ${e.ledger.credits} Credits: ${e.ledger.failure}`);
    throw e;
  }
  if (dryRun) {
    console.log(`Vorpruefung: ${rep.selected} ausgewaehlt, ${rep.planned} bestehen; ohne Credit uebersprungen ${JSON.stringify(rep.skipped)}, Vorpruefung ${JSON.stringify(rep.preflight.skipped)}.`);
    console.log(`Zu kurze Historie heute: Quant ${rep.needBefore.quant}, Technical ${rep.needBefore.technical}, Elliott ${rep.needBefore.elliott}.`);
    console.log(`Plan: ${rep.planned} Titel, hoechstens ${Math.min(rep.planned, rep.budget)} Credits (Budget ${rep.budget}, Monat bisher ${rep.monthSpentBefore}).`);
    for (const t of rep.plan) console.log(`  ${t.ticker} ${t.companyKey} Punkte ${t.points} kurz fuer ${t.need.join("+")}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Rückverlängerung (Plan)\n\n${rep.planned} Titel, höchstens ${Math.min(rep.planned, rep.budget)} Credits: ${rep.plan.map((t) => t.ticker).join(", ") || "keine"}\n`);
    }
    return;
  }
  const md = markdown(rep);
  if (arg("report")) await writeFile(resolve(arg("report")), md);
  console.log(md);
  if (ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
