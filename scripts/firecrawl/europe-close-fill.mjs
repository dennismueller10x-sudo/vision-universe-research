#!/usr/bin/env node
/* Lueckenfuellung der europaeischen Schlusskursreihen aus Fiscal.ai (Firecrawl Alexandria).
 *
 * Marketstack liefert die europaeischen Tagesschluesse unbereinigt (RAW_UNADJUSTED); je Titel fehlen rund 3 % der
 * Handelstage, dazu ein marktweiter Block (etwa April bis Juni 2026). Fiscal.ai hat fuer diese Tage meist einen
 * Schlusskurs, aber BEREINIGT (Dividenden, Kapitalmassnahmen) und ohne Hoch/Tief. Ein gefuellter Tag wird deshalb
 * UMGERECHNET, nie uebernommen:
 *
 *   gefuellt(d) = Fiscal(d) * r(d),  r(d) = rA * (rB / rA) ^ t
 *
 * rA = Marketstack/Fiscal am letzten echten Marketstack-Tag A vor der Luecke, rB am ersten echten Tag B danach,
 * t = Anteil der Handelstage von A bis d an A bis B (geometrische Interpolation des Verhaeltnisses).
 * Verweigert wird (Tag bleibt Luecke, Grund wird gezaehlt):
 *   - Verhaeltnissprung |rB/rA - 1| > 2 % (Kapitalmassnahme, Dividende oder Datenfehler in der Luecke),
 *   - A oder B fehlt bei Fiscal, Luecke laenger als 70 Handelstage, Fiscal hat den Tag nicht,
 *   - ein Schritt mit gefuelltem Tag ueber 50 % (unplausibel),
 *   - der Quellbruch vor B ist kein reiner Luecken-Bruch (Split-Annotation),
 *   - marktweite Schliessung: >= 90 % der Titel des Handelsplatzes fehlen bei Marketstack UND Fiscal hat den Tag
 *     bei <= 10 % der geprueften Titel (mindestens 5); offen erst ab >= 50 %, dazwischen bleibt der Tag offen,
 *   - Titel mit Identitaets-Quarantaene: nur marktweite Marketstack-Ausfaelle (>= 50 % des Handelsplatzes),
 *   - Titel, deren veroeffentlichtes Anzeigefenster der Regelkalender nicht reproduziert (kein sicherer Neubau).
 * Nie gefuellt: vor dem ersten und nach dem letzten echten Marketstack-Tag (der letzte Punkt bleibt immer echt; der
 * Tagesrefresh vergleicht ihn mit Marketstack). Die Rueckverlaengerung der Historie vor den Anbieterbeginn macht scripts/firecrawl/europe-close-extend.mjs
 * (gleiche Kennzeichnung in provenance.fill.dates, eigener Block provenance.fill.extension).
 *
 * Kennzeichnung: gefuellte Tage stehen in provenance.fill.dates der Reihen (closeOnly: es gibt nur den Schluss, Hoch und
 * Tief werden nie erfunden). Beweiskette: Punkte, Segmente, Anzeigefenster und Nachweise (discoverChart, ranges,
 * discoverDisplay) werden mit denselben Bausteinen wie der Tagesrefresh neu gebaut (europe-discover-refresh.mjs);
 * der naechste Refresh reproduziert sie.
 *
 * Vorpruefung ohne Anbieter (seit 21.12.2026, Lauf 50644541690: 277 Credits, dann BLOCKED_SHARE_LIMIT_EXCEEDED:125>37, weil
 * die Kalenderregeln seit #3094 einen neuen CALENDAR_SOURCE_SHA256 haben, die Nachweise der Titel aber noch den alten
 * tragen): vor dem ersten Fiscal-Abruf prueft preflight() fuer jeden geplanten Titel die Kalenderbindung (Nachweise ->
 * veroeffentlichter Kalendereintrag des MIC; der aktuelle Regelkalender muss dessen Sitzungen reproduzieren), die
 * Reproduzierbarkeit der Anzeigefenster und - mit einer Probefuellung nur im Speicher (veroeffentlichte Schluesse,
 * keine Fiscal-Werte) - die Freigabe-Tore (Nachweisbindung, Kalender-Hash, 5-%-Grenze). Ein Titel, der scheitern wuerde,
 * wird ohne Credit uebersprungen; scheitert die Veroeffentlichung als Ganzes, bricht der Lauf vor dem ersten Abruf ab.
 * Gefuellte Fenster binden den Kalender-Hash, den die Nachweise tragen. Ein Titel, den die Fuellung sperren wuerde,
 * bleibt ungefuellt, statt den ganzen Lauf zu verwerfen.
 * Credit-Buchfuehrung: ein Lauf, der nach Abrufen scheitert, schreibt seine Credits mit --ledger-out in eine Datei;
 * der Workflow traegt sie mit --record-failed (nur manifest.fill, Erzeuger) nach. Nachtrag fuer Laeufe vor dieser
 * Regel: UNRECORDED_FAILED_RUNS.
 *
 * Kapitalmassnahmen (seit 20.12.2026, Owner-Entscheidung core/rights/fiscal-display.json derivedAnalytics): aus derselben
 * Fiscal-Antwort leitet der Lauf je abgerufenem Titel Split- und Dividendenereignisse ab (core/europe-price-adjustment.js,
 * Verhaeltnis Marketstack/Fiscal an gemeinsamen echten Tagen; 0 zusaetzliche Credits). Sie stehen als corporateActions
 * (Datum, splitFactor, divCash) in den Reihen; die Schlusskurse selbst bleiben byte-gleich. Angewendet werden sie nur
 * ueber quant/engines/return-series.js#splitFactors (ADR-002).
 *
 * LIZENZ (core/rights/fiscal-display.json): Anzeige in der eigenen App erlaubt, keine Rohdaten-Weitergabe. Die
 * Fiscal-Antworten bleiben im Speicher dieses Prozesses; committet wird nur die normale Anzeige-Reihe, Bericht und
 * Manifest enthalten nur Zaehlungen und Datumsangaben, kein Actions-Artefakt.
 *
 * Aufruf (Schluessel nur in GitHub Actions):
 *   node scripts/firecrawl/europe-close-fill.mjs --dry-run --mode=incremental
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-close-fill.mjs --mode=sample --tickers=SAP.DE,ALV.DE --budget=5
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-close-fill.mjs --mode=incremental --budget=500 --monthly-cap=700
 * Optionen: --out=DIR (Standard discover/data/europe), --root=DIR, --scope=dax|indices|xetr|all, --now=ISO, --report=DATEI
 */
import { readFileSync, existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBaseline, displayWindow, publicWindow, comparable, micCalendar, yearBefore, CALENDAR_SOURCE_SHA256, isFiscalCloseSource } from "../marketstack/europe-discover-refresh.mjs";
import { companyKeyOf, tierOf, checkRights, KEYS_REL } from "./europe-fundamentals.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Calendar = require("../../core/europe-exchange-calendar.js");
const Sessions = require("../../core/europe-session-proof.js");
const Admission = require("../../core/europe-discover-eligibility.js");
const Isolation = require("../../core/europe-publication-isolation.js");
const Home = require("../../core/discover-universe.js");
const Adjust = require("../../core/europe-price-adjustment.js");

export const VERSION = "europe-close-fill-1";
export const OUT_REL = "discover/data/europe";
export const RULES = Object.freeze({
  maxRatioJump: 0.02, maxGapSessions: 70, maxFilledStep: 1.5,
  closureMarketstackShare: 0.9, closureFiscalShare: 0.1, openFiscalShare: 0.5, minFiscalChecked: 5,
  identityMarketWideShare: 0.5, retryDays: 30, monthlyCap: 700, budgetHardCap: 700,
});
const DAY = 86400000;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const hash = (v) => sha(JSON.stringify(v));
const EMPTY_IDENTITY = hash([]);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const round = (x) => Number(x.toFixed(x < 1 ? 6 : 4));
/** Gescheiterte Laeufe, deren Credits nicht in manifest.fill.creditsByMonth stehen (vor --ledger-out/--record-failed).
 *  Der naechste Lauf traegt sie einmal nach (fill.recordedFailedRuns). Nur Zaehlungen. */
export const UNRECORDED_FAILED_RUNS = Object.freeze([
  Object.freeze({ runId: "50644541690", at: "2026-12-20T15:33:56Z", mode: "incremental", credits: 277, failure: "BLOCKED_SHARE_LIMIT_EXCEEDED:125>37" }),
  // Abruf erfolgreich (191 Fuell- und 5 Preisweg-Credits), die Pruefung gegen die Uhr scheiterte am Test, nichts committet.
  Object.freeze({ runId: "50874077643", at: "2026-12-21T19:17:25Z", mode: "incremental", credits: 196, failure: "VERIFY_FAILED_AFTER_FETCH" }),
  Object.freeze({ runId: "50890270566", at: "2026-12-21T20:30:00Z", mode: "incremental", credits: 196, failure: "VERIFY_FAILED_AFTER_FETCH:FUTURE_CLOSE_IN_CALENDAR" }),
]);
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };

/* ------------------------------------------------------------------ Fiscal-Antwort */
const CLOSE_KEYS = ["closePrice", "close", "price"];
/** Tagesschluesse (Datum, Schluss) aus einer Fiscal-prices/daily-Antwort; nur im Speicher. */
export function fiscalBars(body) {
  const list = Array.isArray(body?.prices) ? body.prices : Array.isArray(body?.data) ? body.data : [];
  const out = new Map();
  for (const b of list) {
    const d = String(b?.date ?? "").slice(0, 10); const k = CLOSE_KEYS.find((x) => Number(b?.[x]) > 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && k) out.set(d, Number(b[k]));
  }
  return { bars: out, currency: typeof body?.tradingCurrency === "string" ? body.tradingCurrency.toUpperCase() : null };
}

/* ------------------------------------------------------------------ Marktweite Tage */
/** Anteil der Titel je Handelsplatz und Tag, die bei Marketstack fehlen (nur Titel, deren Reihe den Tag umspannt). */
export function marketstackMissingShare(entries) {
  const byMic = new Map();
  for (const { mic, points } of entries) {
    if (!points.length) continue;
    const have = new Set(points.map((p) => p[0]));
    const m = byMic.get(mic) || byMic.set(mic, new Map()).get(mic);
    for (const { date } of Calendar.sessions(mic, points[0][0], points.at(-1)[0])) {
      const c = m.get(date) || m.set(date, { spanned: 0, missing: 0 }).get(date);
      c.spanned++; if (!have.has(date)) c.missing++;
    }
  }
  const share = new Map();
  for (const [mic, m] of byMic) share.set(mic, new Map([...m].map(([d, c]) => [d, c.missing / c.spanned])));
  return share;
}

/** Status marktweiter Tage aus gesammelten Fiscal-Zaehlungen (checked: Titel mit Fiscal-Reihe ueber den Tag, has: mit Balken). */
export function marketDayStatus({ checked, has }) {
  if (checked < RULES.minFiscalChecked) return "UNDECIDED";
  const r = has / checked;
  if (r <= RULES.closureFiscalShare) return "CLOSED";
  if (r >= RULES.openFiscalShare) return "OPEN";
  return "AMBIGUOUS";
}

/* ------------------------------------------------------------------ Luecken einer Reihe */
/** Quellluecken der langen Reihe: zwei aufeinanderfolgende echte Tage A, B mit fehlenden Regelkalender-Sitzungen
 *  dazwischen, bei denen B in den veroeffentlichten Segmenten ein Segment beginnt (der Quellkalender sah dort eine Luecke). */
/** Ende der Rueckverlaengerung einer Reihe (provenance.fill.extension.to, europe-close-extend.mjs) oder null: Luecken bis
 *  dorthin liegen vor dem Anbieterbeginn (Fiscal hatte den Tag nicht) und sind keine Marketstack-Quellluecken. */
export const extensionEnd = (series) => { const t = series?.provenance?.fill?.extension?.to; return typeof t === "string" ? t : null; };
export function sourceGaps(points, segments, mic, notThrough = null) {
  if (points.length < 2) return [];
  const sessions = Calendar.sessions(mic, points[0][0], points.at(-1)[0]).map((x) => x.date);
  const idx = new Map(sessions.map((d, i) => [d, i]));
  const starts = new Set(segments.slice(1).map((g) => g[0][0]));
  const gaps = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!idx.has(a[0]) || !idx.has(b[0])) continue;
    const n = idx.get(b[0]) - idx.get(a[0]) - 1;
    if (n <= 0) continue;
    if (notThrough && b[0] <= notThrough) continue;
    gaps.push({ a, b, ia: idx.get(a[0]), ib: idx.get(b[0]), missing: sessions.slice(idx.get(a[0]) + 1, idx.get(b[0])), sourceBreak: starts.has(b[0]) });
  }
  return gaps;
}

/** Eine Luecke ueberbruecken. ctx: fiscal (Map), dayStatus(date) -> OPEN|CLOSED|UNDECIDED|AMBIGUOUS|NORMAL,
 *  identityProtected, marketWide(date) -> bool, annotated (Set von Datumsangaben mit Split-/Konfliktbruch). */
export function bridgeGap(gap, ctx) {
  const days = gap.missing.length, res = { filled: [], refused: {} };
  const refuseAll = (reason) => { res.refused[reason] = days; return res; };
  if (!gap.sourceBreak) return refuseAll("NOT_A_SOURCE_GAP");
  if (ctx.annotated && ctx.annotated.has(gap.b[0])) return refuseAll("NON_GAP_BREAK");
  if (days > (ctx.maxGapSessions ?? RULES.maxGapSessions)) return refuseAll("GAP_TOO_LONG");
  const fa = ctx.fiscal.get(gap.a[0]), fb = ctx.fiscal.get(gap.b[0]);
  if (!(fa > 0) || !(fb > 0)) return refuseAll("ANCHOR_MISSING_IN_FISCAL");
  const rA = gap.a[1] / fa, rB = gap.b[1] / fb;
  if (Math.abs(rB / rA - 1) > RULES.maxRatioJump) return refuseAll("RATIO_JUMP");
  const span = gap.ib - gap.ia, filled = [];
  gap.missing.forEach((d, k) => {
    const status = ctx.dayStatus ? ctx.dayStatus(d) : "NORMAL";
    if (status === "CLOSED") { bump(res.refused, "MARKET_CLOSED"); return; }
    if (status === "UNDECIDED" || status === "AMBIGUOUS") { bump(res.refused, "MARKET_WIDE_" + status); return; }
    if (ctx.identityProtected && !(ctx.marketWide && ctx.marketWide(d))) { bump(res.refused, "IDENTITY_PROTECTED"); return; }
    const f = ctx.fiscal.get(d);
    if (!(f > 0)) { bump(res.refused, "FISCAL_MISSING_DAY"); return; }
    const t = (k + 1) / span;
    filled.push([d, round(f * rA * Math.pow(rB / rA, t))]);
  });
  // Plausibilitaet: kein Schritt ueber 50 % an einem gefuellten Tag (die Quelle selbst bleibt unangetastet).
  const seq = [gap.a, ...filled, gap.b];
  if (filled.length) for (let i = 1; i < seq.length; i++) {
    const r = seq[i][1] / seq[i - 1][1];
    if (r > RULES.maxFilledStep || r < 1 / RULES.maxFilledStep) { res.refused = { STEP_IMPLAUSIBLE: days }; res.filled = []; return res; }
  }
  res.filled = filled;
  return res;
}

/** Neue Segmente: die alten Brueche bleiben, ausser vor B, wenn die Luecke A..B ganz gefuellt ist; innerhalb einer
 *  teilweise gefuellten Luecke beginnt nach jedem verbliebenen Loch ein neues Segment (wie beim Close-Evaluator). */
export function rebuildSegments(oldSegments, points, gapFills) {
  const breaks = new Set(oldSegments.slice(1).map((g) => g[0][0]));
  for (const g of gapFills) {
    if (!g.filled.length) continue;
    const have = new Set(g.filled.map((p) => p[0]));
    let prevPresent = true;
    for (const d of g.gap.missing) {
      if (have.has(d)) { if (!prevPresent) breaks.add(d); prevPresent = true; } else prevPresent = false;
    }
    if (prevPresent) breaks.delete(g.gap.b[0]); else breaks.add(g.gap.b[0]);
  }
  const segs = [];
  for (const p of points) { if (!segs.length || breaks.has(p[0])) segs.push([]); segs.at(-1).push(p); }
  return segs;
}

/** Fuellplan eines Titels (rein, ohne I/O). */
export function planTitle({ long, mic, fiscal, dayStatus, identityProtected, marketWide, annotated }) {
  const gaps = sourceGaps(long.points, long.segments, mic, extensionEnd(long));
  const fills = [], refused = {}; let filledDays = 0;
  for (const gap of gaps) {
    const r = bridgeGap(gap, { fiscal, dayStatus, identityProtected, marketWide, annotated });
    for (const [k, n] of Object.entries(r.refused)) bump(refused, k, n);
    if (r.filled.length) { fills.push({ gap, filled: r.filled }); filledDays += r.filled.length; }
  }
  const added = fills.flatMap((f) => f.filled);
  const points = [...long.points, ...added].sort((a, b) => a[0].localeCompare(b[0]));
  const segments = added.length ? rebuildSegments(long.segments, points, fills) : long.segments;
  return { points, segments, filledDates: added.map((p) => p[0]).sort(), filledDays, refused, gaps: gaps.length };
}

/* ------------------------------------------------------------------ Auswahl */
function inScope(sec, scope) {
  const t = tierOf(sec);
  return scope === "dax" ? t === 0 : scope === "indices" ? t <= 3 : scope === "xetr" ? t <= 4 : true;
}
/** Welche Titel brauchen einen Abruf? Nie geprueft, neue Luecken seit der letzten Pruefung, oder offene
 *  Luecken und die letzte Pruefung liegt RULES.retryDays zurueck. Gesperrte Titel (ohne Kurs) nicht. */
export function selectTitles({ catalog, long, state, overrides, mode, scope = "all", tickers = null, today }) {
  const blocked = new Set(catalog.securities.filter((s) => s.listings[0].discoverPublication?.status === "BLOCKED").map((s) => s.securityId));
  const out = [];
  for (const sec of catalog.securities) {
    const l = sec.listings[0];
    if (tickers && !tickers.includes(sec.ticker) && !tickers.includes(l.ticker)) continue;
    if (!tickers && !inScope(sec, scope)) continue;
    if (blocked.has(sec.securityId)) continue;
    // Reihen aus dem zweiten Preisweg (ganz aus Fiscal, europe-fiscal-close-source.mjs) haben keine Marketstack-Luecken.
    if (isFiscalCloseSource(sec)) continue;
    const companyKey = companyKeyOf(sec, overrides);
    if (!companyKey) continue;
    const series = long.get(sec.securityId);
    const gaps = sourceGaps(series.points, series.segments, l.mic, extensionEnd(series)).filter((g) => g.sourceBreak);
    const prev = state[sec.securityId];
    let reason = null;
    if (mode === "sample") reason = "SAMPLE";
    else if (!gaps.length) continue;
    else if (!prev || prev.companyKey !== companyKey) reason = "NEW";
    else if (gaps.some((g) => g.b[0] > (prev.checkedThrough || ""))) reason = "NEW_GAP";
    else if (addDays(prev.checkedAt, RULES.retryDays) <= today) reason = "RETRY";
    if (!reason) continue;
    out.push({ securityId: sec.securityId, ticker: sec.ticker, mic: l.mic, companyKey, tier: tierOf(sec), reason, openDays: gaps.reduce((n, g) => n + g.missing.length, 0) });
  }
  return out.sort((a, b) => a.tier - b.tier || b.openDays - a.openDays || a.ticker.localeCompare(b.ticker));
}

/* ------------------------------------------------------------------ Merge in die Veroeffentlichung */
/** Baseline + Fuellplaene -> naechste Projektion (rein). fills: Map securityId -> planTitle-Ergebnis + {evidence}. */
/** Schranke: eine Fuellung aendert und entfernt nie einen bestehenden Schlusskurs; jeder neue Tag steht in filledDates. */
export function assertOnlyAdded(before, after, filledDates, id = "") {
  const now = new Map(after.map((p) => [p[0], p[1]])), filled = new Set(filledDates), had = new Set(before.map((p) => p[0]));
  for (const [d, c] of before) if (now.get(d) !== c) throw Error("FILL_CHANGED_EXISTING_CLOSE:" + id);
  for (const d of filled) if (had.has(d)) throw Error("FILL_MARKED_EXISTING_DAY:" + id);
  for (const [d] of after) if (!had.has(d) && !filled.has(d)) throw Error("FILL_UNMARKED_DAY:" + id);
}

/** calendarSha: Map MIC -> Kalender-Hash, den die neuen Fenster binden (calendarBinding; Standard der aktuelle Regel-Hash).
 *  Ein Titel, dessen Neubau scheitert, bleibt unveraendert (failed); ein Titel, den die Fuellung sperren wuerde, steht in
 *  harmed (der Aufrufer laesst ihn weg und mergt neu); die 5-%-Grenze meldet failure statt zu werfen. */
/** Quelle der Fuellung: Standard Fiscal (dieser Erzeuger); scripts/marketstack/europe-gap-venue-fill.mjs uebergibt
 *  die Marketstack-Quelle (Wiederabruf und Ersatzplatz). provFill(alt, Tage, plan, Punkte) baut provenance.fill. */
export const FISCAL_FILL_SOURCE = Object.freeze({
  meta: (now) => ({ kind: "FISCAL_CLOSE_GAP_FILL", version: VERSION, provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", method: "RATIO_BRIDGED_CLOSE", closeOnly: true, evaluatedAt: now }),
  evidence: (plan) => ({ version: VERSION, provider: "FISCAL_AI", companyKey: plan.companyKey, fiscalResponseSha256: plan.fiscalResponseSha256, filledDatesSha256: hash(plan.filledDates), rules: RULES }),
  // Ein frueherer Marketstack-Eintrag (Ersatzplatz) bleibt erhalten; die Tage stehen weiter in dates.
  provFill: (old, dates, plan, points, meta) => ({ ...(old?.marketstack ? { marketstack: old.marketstack } : {}), ...meta, rightsRef: "core/rights/fiscal-display.json", dates }),
});
export function mergeFill({ baseline, fills, now, calendarSha = null, source = FISCAL_FILL_SOURCE }) {
  const catalog = structuredClone(baseline.catalog);
  const files = { series: new Map(), long: new Map() }, rows = [], failed = new Map();
  const pristine = new Map(baseline.catalog.securities.map((s, i) => [s.securityId, i]));
  for (const [ci, s] of catalog.securities.entries()) {
    const plan = fills.get(s.securityId);
    if (!plan || !plan.filledDates.length) continue;
    try {
    const l = s.listings[0], base = l.discoverChart, maxOld = base.ranges.MAX, long = baseline.long.get(s.securityId), one = baseline.series.get(s.securityId);
    const { points, segments } = plan;
    const lastDate = points.at(-1)[0];
    // Rueckverlaengerung (europe-close-extend.mjs): nur Tage VOR dem ersten veroeffentlichten Schluss kommen hinzu.
    const ext = plan.extendedDates?.length ? plan.extendedDates : null;
    if (lastDate !== long.points.at(-1)[0]) throw Error("FILL_CHANGED_SERIES_ENDS:" + s.securityId);
    if (ext ? !(points[0][0] === ext[0] && ext.at(-1) < long.points[0][0] && ext.every((d) => plan.filledDates.includes(d))) : points[0][0] !== long.points[0][0]) throw Error("FILL_CHANGED_SERIES_ENDS:" + s.securityId);
    assertOnlyAdded(long.points, points, plan.filledDates, s.securityId);
    const evidence = source.evidence(plan);
    const fillMeta = source.meta(now);
    const proofKey = source.proofKey || "fill";
    const sourceInputSha256 = hash({ previous: maxOld.sourceInputSha256, [proofKey]: evidence });
    const maxPatch = { pointsSha256: hash(points), segmentsSha256: hash(segments), observationCount: points.length, sourceInputSha256,
      ...(ext ? { firstDate: points[0][0], spanDays: (Date.parse(lastDate) - Date.parse(points[0][0])) / DAY } : {}) };
    const maxProof = { ...maxOld, ...maxPatch, [proofKey]: { ...fillMeta, [proofKey === "fill" ? "filled" : "extended"]: plan.filledDates.length } };
    maxProof.evidenceRef = { verified: true, sha256: hash({ previous: maxOld.evidenceRef.sha256, [proofKey]: evidence, pointsSha256: maxProof.pointsSha256, segmentsSha256: maxProof.segmentsSha256, calendarSha256: maxOld.calendarSourceSha256, immutableExclusionsSha256: maxOld.immutableExclusionsSha256 }) };
    const cut = yearBefore(lastDate), shortPoints = points.filter((p) => p[0] > cut), shortSegments = segments.map((g) => g.filter((p) => p[0] > cut)).filter((g) => g.length);
    const shortFilled = plan.filledDates.filter((d) => d > cut);
    const shortProof = { ...base, firstDate: shortPoints[0][0], observationCount: shortPoints.length, spanDays: (Date.parse(lastDate) - Date.parse(shortPoints[0][0])) / DAY,
      pointsSha256: hash(shortPoints), segmentsSha256: hash(shortSegments), sourceInputSha256, [proofKey]: { ...fillMeta, [proofKey === "fill" ? "filled" : "extended"]: shortFilled.length } };
    shortProof.evidenceRef = { verified: true, sha256: hash({ parent: maxProof.evidenceRef.sha256, pointsSha256: shortProof.pointsSha256, segmentsSha256: shortProof.segmentsSha256 }) };
    const ranges = {};
    for (const [k, r] of Object.entries(base.ranges)) ranges[k] = k === "MAX" ? maxProof : { ...r, ...maxPatch, evidenceRef: maxProof.evidenceRef, [proofKey]: maxProof[proofKey] };
    Object.keys(base).forEach((k) => delete base[k]);
    Object.assign(base, shortProof, { ranges });
    l.history = { ...l.history, observations: shortPoints.length };
    // Anzeigefenster mit dem Regelkalender neu (wie im Tagesrefresh); Identitaets-Quarantaene nie besser als vorher.
    const oldDisplay = l.discoverDisplay.ranges, identitySha = oldDisplay["1Y"].identityQuarantineDatesSha256;
    const bound = calendarSha?.get(l.mic) ?? CALENDAR_SOURCE_SHA256;
    const cal1 = { ...micCalendar(l.mic, addDays(shortPoints[0][0], -10), lastDate), sourceSha256: bound }, calMax = { ...micCalendar(l.mic, points[0][0], lastDate), sourceSha256: bound };
    const w1 = displayWindow(shortPoints, shortSegments, cal1, l.mic, shortProof, identitySha);
    if (identitySha !== EMPTY_IDENTITY && w1.chartStatus === "CHART_READY" && oldDisplay["1Y"].chartStatus !== "CHART_READY") w1.chartStatus = "CHART_LIMITED";
    const fresh = displayWindow(points, segments, calMax, l.mic, maxProof, identitySha);
    let wMax;
    if (ext) wMax = extensionWindow(oldDisplay.MAX, fresh, long.points, points, calMax, maxProof, identitySha, bound);
    else {
      if (!sameStructure(fresh, oldDisplay.MAX, ["segmentStartDates", "displaySegmentsSha256"])) throw Error("FILL_CHANGED_SAFE_HISTORY:" + s.securityId);
      wMax = contractWindow(oldDisplay.MAX, fresh, long.points, plan.filledDates, maxProof, identitySha, bound);
    }
    const policies = { "1Y": publicWindow(w1) };
    for (const k of Object.keys(oldDisplay)) if (k !== "1Y") policies[k] = wMax;
    l.discoverDisplay = { ...l.discoverDisplay, ranges: policies };
    const card = { symbol: l.ticker, companyName: s.name, securityId: s.securityId, companyId: s.companyId, listingId: l.listingId, region: "EUROPE", currency: l.currency, asOf: l.latest.date,
      price: { value: w1._window.points.at(-1)[1] }, priceSeries: { points: w1._window.points }, visualQualityStatus: w1._q.visualQualityStatus,
      logoQuality: s.logo?.status === "LOGO_SUSPECT" ? "LOGO_FALLBACK" : s.logo?.status, performanceComparable: w1._segments.length === 1, cardFundamentals: s.cardFundamentals };
    if (s.homeCardQuality) s.homeCardQuality = Home.homeCardQuality(card);
    const prov = (p, ev, dates, pts) => ({ ...p, evidenceRef: ev, sourceInputSha256, fill: source.provFill(p?.fill, dates, plan, pts, fillMeta) });
    files.series.set(s.securityId, { ...one, points: shortPoints, segments: shortSegments, provenance: prov(one.provenance, shortProof.evidenceRef.sha256, mergeDates(one.provenance?.fill?.dates, shortFilled, shortPoints), shortPoints) });
    files.long.set(s.securityId, { ...long, points, segments, provenance: prov(long.provenance, maxProof.evidenceRef.sha256, mergeDates(long.provenance?.fill?.dates, plan.filledDates, points), points) });
    rows.push({ securityId: s.securityId, filled: plan.filledDates.length, filled1Y: shortFilled.length,
      before: { segments1Y: oldDisplay["1Y"].segmentStartDates.length, missingRatio1Y: oldDisplay["1Y"].missingRatio, status1Y: oldDisplay["1Y"].chartStatus },
      after: { segments1Y: w1.segmentStartDates.length, missingRatio1Y: w1.missingRatio, status1Y: w1.chartStatus, missingRatioMax: wMax.missingRatio, statusMax: wMax.chartStatus } });
    } catch (e) {
      // Ein Titel, der sich nicht sicher neu bauen laesst, bleibt wie veroeffentlicht; der Lauf geht weiter.
      catalog.securities[ci] = structuredClone(baseline.catalog.securities[pristine.get(s.securityId)]);
      files.series.delete(s.securityId); files.long.delete(s.securityId);
      failed.set(s.securityId, String(e.message).split(":")[0]);
    }
  }
  // Sitzungsnachweis und Freigabe je Aktie: der Lueckenlauf hebt keine Sperre auf und setzt keine neue ohne Grund.
  const projected = Sessions.refreshCatalog(catalog, baseline.calendar, { now });
  const previous = new Map((baseline.manifest.publication?.blocked || []).map((b) => [b.securityId, b]));
  for (const s of projected.securities) delete s.listings[0].discoverPublication;
  const blocked = [];
  for (const s of projected.securities) {
    const l = s.listings[0], prev = previous.get(s.securityId);
    if (prev) { blocked.push(prev); continue; }
    const e = Admission.evaluate(s, l, now);
    if (!e.DISCOVER_ELIGIBLE) blocked.push({ securityId: s.securityId, ticker: l.ticker, mic: l.mic, ...Isolation.classify(null, null, e.discoverReasonCodes), admissionReasons: e.discoverReasonCodes });
  }
  const refresh = baseline.manifest.refresh || {};
  const filledIds = new Set(rows.map((r) => r.securityId));
  const harmed = blocked.filter((b) => !previous.has(b.securityId) && filledIds.has(b.securityId)).map((b) => ({ securityId: b.securityId, reasons: b.admissionReasons || [] }));
  if (harmed.length) return { catalog: projected, files, rows, failed, harmed, publication: null, newlyBlocked: [], failure: null };
  const counted = Isolation.counted(blocked, refresh.preExcluded, refresh.delisted), limit = Isolation.maxBlockedFor(projected.securities.length);
  if (counted.length > limit) return { catalog: projected, files, rows, failed, harmed: [], publication: null, newlyBlocked: [], failure: "BLOCKED_SHARE_LIMIT_EXCEEDED:" + counted.length + ">" + limit + ":" + counted.slice(0, 5).map((b) => b.securityId + "=" + (b.admissionReasons || [b.reasonCode]).join("+")).join(",") };
  const publication = Isolation.build(blocked, now, sha, refresh.preExcluded, refresh.delisted, projected.securities.length);
  const flagged = new Map(publication.blocked.map((b) => [b.securityId, b]));
  for (const s of projected.securities) { const b = flagged.get(s.securityId); s.listings[0].discoverPublication = b ? { status: "BLOCKED", reasonClass: b.reasonClass, reasonCode: b.reasonCode } : { status: "ADMITTED" }; }
  const wrong = projected.securities.filter((s) => Admission.evaluate(s, s.listings[0], now).DISCOVER_ELIGIBLE === flagged.has(s.securityId)).map((s) => s.securityId);
  if (wrong.length) return { catalog: projected, files, rows, failed, harmed: [], publication: null, newlyBlocked: [], failure: "PUBLICATION_ISOLATION_INCONSISTENT:" + wrong.slice(0, 5).join(",") };
  const newlyBlocked = publication.blocked.filter((b) => !previous.has(b.securityId)).map((b) => b.securityId);
  return { catalog: projected, files, rows, failed, harmed: [], publication, newlyBlocked, failure: null };
}
/** Kapitalmassnahmen eines Titels in seine Reihen (Kurz- und Langreihe) schreiben; Punkte und Segmente bleiben. */
export function withActions(file, actions) {
  if (!file || !actions) return file;
  const first = file.points[0][0], last = file.points.at(-1)[0];
  return { ...file, corporateActions: { ...actions, events: actions.events.filter((e) => e.date > first && e.date <= last) } };
}
/** Titel mit einem Kurssprung ueber RULES_JUMP (Faktor) zwischen zwei aufeinanderfolgenden Schluessen, vor und nach der Bereinigung. */
export const JUMP_FACTOR = 1.8;
export function jumpDates(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) { const r = points[i][1] / points[i - 1][1]; if (r > JUMP_FACTOR || r < 1 / JUMP_FACTOR) out.push(points[i][0]); }
  return out;
}
export function jumpSummary(baseline, longFiles) {
  const rows = [];
  for (const s of baseline.catalog.securities) {
    const long = longFiles.get(s.securityId) || baseline.long.get(s.securityId);
    const before = jumpDates(long.points);
    if (!before.length) continue;
    const after = jumpDates(Adjust.adjust(long.points, null, long.corporateActions).points);
    const splits = (long.corporateActions?.events || []).filter((e) => e.kind === "SPLIT").map((e) => ({ date: e.date, ratio: e.ratio, splitFactor: e.splitFactor }));
    rows.push({ securityId: s.securityId, before: before.length, after: after.length, splits });
  }
  return { series: rows.length, seriesAfter: rows.filter((r) => r.after > 0).length, rows };
}
function mergeDates(old, added, points) { const keep = new Set(points.map((p) => p[0])); return [...new Set([...(old || []), ...added])].filter((d) => keep.has(d)).sort(); }

/** Strukturfelder eines Anzeigefensters (sichere Historie, Segmentgrenzen), die der Regelkalender reproduzieren muss.
 *  Die Fehlquote der langen Fenster stammt aus dem frueheren Quellkalender und wird nur fortgeschrieben. */
const STRUCTURE = ["safeHistoryStart", "truncated", "reasonCodes", "segmentStartDates", "displaySegmentsSha256"];
export function sameStructure(fresh, old, skip = []) {
  const p = publicWindow(fresh);
  return STRUCTURE.filter((k) => !skip.includes(k)).every((k) => JSON.stringify(p[k]) === JSON.stringify(old[k]));
}
/** Langes Fenster nach der Fuellung: wie extendWindow im Tagesrefresh wird die alte Fehlquote zerlegt und
 *  fortgeschrieben (gefuellte Tage zaehlen als Beobachtung statt als Fehltag); Segmentgrenzen und Luecken-
 *  statistik kommen aus dem Regelkalender ueber der neuen Reihe. Ein gesperrtes Fenster bleibt gesperrt. */
export function contractWindow(old, fresh, oldPoints, filledDates, proof, identitySha, calendarSha = CALENDAR_SOURCE_SHA256) {
  const obs = oldPoints.filter((p) => p[0] >= old.safeHistoryStart).length;
  const oldMissing = Math.round(old.missingRatio * obs / (1 - old.missingRatio));
  if (oldMissing / (obs + oldMissing) !== old.missingRatio) throw Error("PREVIOUS_WINDOW_NOT_DECOMPOSABLE");
  const fv = filledDates.filter((d) => d >= old.safeHistoryStart).length, missing = oldMissing - fv;
  if (missing < 0) throw Error("FILL_EXCEEDS_RECORDED_MISSING");
  const ratio = missing / (obs + fv + missing), q = fresh._q;
  const unsafe = q.breaks.some((b) => ["UNKNOWN_BREAK", "UNSAFE_BREAK"].includes(b.classification));
  const status = (s) => s === "BROKEN" ? "BROKEN" : q.largeGapCount || ratio > 0.1 ? "MAJOR_GAPS" : missing || q.breaks.length ? "MINOR_GAPS" : "CLEAN";
  let chartStatus = old.chartStatus === "CHART_BLOCKED" || unsafe ? "CHART_BLOCKED" : !q.largeGapCount && !q.breaks.length && ratio <= 0.02 ? "CHART_READY" : "CHART_LIMITED";
  if (identitySha !== EMPTY_IDENTITY && chartStatus === "CHART_READY" && old.chartStatus !== "CHART_READY") chartStatus = "CHART_LIMITED";
  return { ...old, sourcePointsSha256: proof.pointsSha256, sourceSegmentsSha256: proof.segmentsSha256, calendarSha256: calendarSha, identityQuarantineDatesSha256: identitySha,
    visualQualityStatus: status(old.visualQualityStatus), originalVisualQualityStatus: old.truncated ? old.originalVisualQualityStatus : status(old.originalVisualQualityStatus),
    longestMissingGapSessions: q.longestMissingGapSessions, missingRatio: ratio, segmentStartDates: fresh.segmentStartDates, displaySegmentsSha256: fresh.displaySegmentsSha256, chartStatus };
}

/** Langes Fenster nach einer Rueckverlaengerung (europe-close-extend.mjs): Struktur (sicherer Anfang, Segmentgrenzen,
 *  Anzeige-Hash) aus dem Regelkalender ueber der verlaengerten Reihe; ab dem alten sicheren Anfang muss sie die
 *  veroeffentlichte Struktur unveraendert reproduzieren. Die alte Fehlquote wird zerlegt und um die Sitzungen des neu
 *  sichtbaren Stuecks fortgeschrieben (wie extendWindow im Tagesrefresh, nur nach vorne). Ein gesperrtes Fenster wird
 *  nicht verlaengert, ein Status wird nie besser. */
export function extensionWindow(old, fresh, oldPoints, points, calendar, proof, identitySha, calendarSha = CALENDAR_SOURCE_SHA256) {
  if (old.chartStatus === "CHART_BLOCKED") throw Error("EXTENSION_WINDOW_BLOCKED");
  const p = publicWindow(fresh), oldStart = old.safeHistoryStart;
  if (p.safeHistoryStart > oldStart) throw Error("EXTENSION_CHANGED_SAFE_HISTORY");
  const after = (list) => list.filter((d) => d > oldStart);
  if (JSON.stringify(after(p.segmentStartDates)) !== JSON.stringify(after(old.segmentStartDates))) throw Error("EXTENSION_CHANGED_SEGMENTS");
  const obs = oldPoints.filter((x) => x[0] >= oldStart).length;
  const oldMissing = Math.round(old.missingRatio * obs / (1 - old.missingRatio));
  if (oldMissing / (obs + oldMissing) !== old.missingRatio) throw Error("PREVIOUS_WINDOW_NOT_DECOMPOSABLE");
  const extObs = points.filter((x) => x[0] >= p.safeHistoryStart && x[0] < oldStart).length;
  const extSessions = calendar.sessions.filter((x) => (x.date || x) >= p.safeHistoryStart && (x.date || x) < oldStart).length;
  if (extSessions < extObs) throw Error("EXTENSION_OFF_CALENDAR");
  const missing = oldMissing + extSessions - extObs, ratio = missing / (obs + extObs + missing), q = fresh._q;
  const unsafe = q.breaks.some((b) => ["UNKNOWN_BREAK", "UNSAFE_BREAK"].includes(b.classification));
  const rank = ["CLEAN", "MINOR_GAPS", "MAJOR_GAPS", "BROKEN"], worst = (a, b) => rank[Math.max(rank.indexOf(a), rank.indexOf(b))];
  const status = (s) => worst(s, q.largeGapCount || ratio > 0.1 ? "MAJOR_GAPS" : missing || q.breaks.length ? "MINOR_GAPS" : "CLEAN");
  let chartStatus = unsafe ? "CHART_BLOCKED" : !q.largeGapCount && !q.breaks.length && ratio <= 0.02 ? "CHART_READY" : "CHART_LIMITED";
  if (chartStatus === "CHART_READY" && old.chartStatus !== "CHART_READY") chartStatus = "CHART_LIMITED";
  return { ...old, sourcePointsSha256: proof.pointsSha256, sourceSegmentsSha256: proof.segmentsSha256, calendarSha256: calendarSha, identityQuarantineDatesSha256: identitySha,
    safeHistoryStart: p.safeHistoryStart, truncated: p.truncated, reasonCodes: p.reasonCodes,
    visualQualityStatus: status(old.visualQualityStatus), originalVisualQualityStatus: worst(old.originalVisualQualityStatus, p.originalVisualQualityStatus),
    longestMissingGapSessions: q.longestMissingGapSessions, missingRatio: ratio, segmentStartDates: p.segmentStartDates, displaySegmentsSha256: p.displaySegmentsSha256, chartStatus };
}

/** Schreibt die neue Projektion in das Erzeuger-Verzeichnis (gleiche Huellen wie der Tagesrefresh). */
/** stateKey: Feld des Manifests fuer den Laufstand (Fiscal: fill; Marketstack-Ersatzplatz: marketstackFill). */
export async function writeFill({ root, out, baseline, merged, fillState, now, stateKey = "fill" }) {
  const output = resolve(out);
  if (output.startsWith(resolve(root) + "/") && output !== resolve(root, OUT_REL)) throw Error("OWNED_OUTPUT_PATH_REQUIRED");
  const manifest = structuredClone(baseline.manifest);
  async function emit(name, data) {
    const bytes = JSON.stringify(data) + "\n";
    if (bytes.includes("/workspace/") || bytes.includes("access_key") || bytes.includes("evidenceRoot") || bytes.includes("normalizedPath") || bytes.includes("rawResponseId") || bytes.includes("FIRECRAWL_API_KEY")) throw Error("PRIVATE_EVIDENCE_DISCLOSURE");
    const path = join(output, name); await mkdir(dirname(path), { recursive: true }); await writeFile(path, bytes);
    return { url: "/discover/data/europe/" + name, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) };
  }
  for (const [id, data] of merged.files.series) manifest.series[id] = await emit("series/" + id + ".json", data);
  for (const [id, data] of merged.files.long) { const b = await emit("series-long/" + id + ".json", data); for (const k of Object.keys(manifest.history[id])) manifest.history[id][k] = b; }
  manifest.catalog = await emit("catalog.json", merged.catalog);
  manifest.generatedAt = now;
  manifest.publication = merged.publication;
  manifest[stateKey] = fillState;
  Isolation.verify(manifest, merged.catalog, sha);
  await emit("manifest.json", manifest);
  return manifest;
}

/* ------------------------------------------------------------------ Vorpruefung (ohne Anbieter) */
/** Kalenderbindung je MIC: der Hash, den die Nachweise tragen muessen und den neue Fenster binden. Gleich dem
 *  aktuellen Regel-Hash, oder - nach einer Regelaenderung vor dem naechsten Tagesrefresh - der Hash des
 *  veroeffentlichten Kalendereintrags, wenn der aktuelle Regelkalender dessen Sitzungen exakt reproduziert. */
export function calendarBinding(calendar) {
  const out = new Map();
  for (const [mic, e] of Object.entries(calendar?.calendars || {})) {
    if (e.sourceSha256 === CALENDAR_SOURCE_SHA256) { out.set(mic, { ok: true, sha: e.sourceSha256 }); continue; }
    const same = JSON.stringify(micCalendar(mic, e.coverageFrom, e.coverageTo).sessions) === JSON.stringify(e.sessions);
    out.set(mic, same ? { ok: true, sha: e.sourceSha256, viaPublishedEntry: true } : { ok: false, reason: "CALENDAR_REFRESH_REQUIRED" });
  }
  return out;
}
/** Grund, warum ein Titel nicht sicher neu gebaut werden kann (ohne Fiscal-Daten), oder null. */
export function titleBlocker(s, one, long, binding) {
  const l = s.listings[0], b = binding.get(l.mic);
  if (!b) return "CALENDAR_ENTRY_MISSING";
  if (!b.ok) return b.reason;
  const proofs = [l.discoverChart, ...Object.values(l.discoverChart.ranges || {})], windows = Object.values(l.discoverDisplay.ranges || {});
  if (proofs.some((p) => p.calendarSourceSha256 !== b.sha) || windows.some((w) => w.calendarSha256 !== b.sha)) return "PROOF_CALENDAR_NOT_BOUND";
  // Sicherer Neubau nur, wenn der Regelkalender die veroeffentlichten Fenster reproduziert.
  const disp = l.discoverDisplay.ranges, idSha = disp["1Y"].identityQuarantineDatesSha256;
  const again1 = displayWindow(one.points, one.segments, micCalendar(l.mic, addDays(one.points[0][0], -10), one.points.at(-1)[0]), l.mic, l.discoverChart, idSha);
  const againMax = displayWindow(long.points, long.segments, micCalendar(l.mic, long.points[0][0], long.points.at(-1)[0]), l.mic, l.discoverChart.ranges.MAX, idSha);
  for (const [w, old] of [[again1, disp["1Y"]], [againMax, disp.MAX]]) if (idSha !== EMPTY_IDENTITY && w.chartStatus === "CHART_READY" && old.chartStatus !== "CHART_READY") w.chartStatus = "CHART_LIMITED";
  if (comparable(again1) !== comparable(disp["1Y"]) || !sameStructure(againMax, disp.MAX)) return "DISPLAY_WINDOW_NOT_REPRODUCIBLE";
  return null;
}
/** Probefuellung nur im Speicher: jede fuellbare Quellluecke mit dem geometrischen Mittelweg zwischen den echten
 *  Nachbarschluessen (keine Fiscal-Werte; nie geschrieben). Prueft die Beweiskette, nicht die Kurse. */
export function probePlan(long, mic) {
  const fiscal = new Map(long.points);
  for (const g of sourceGaps(long.points, long.segments, mic, extensionEnd(long))) {
    const span = g.ib - g.ia;
    g.missing.forEach((d, k) => fiscal.set(d, g.a[1] * Math.pow(g.b[1] / g.a[1], (k + 1) / span)));
  }
  return planTitle({ long, mic, fiscal });
}
/** Vorpruefung vor dem ersten Abruf: Titel, die scheitern wuerden, fallen ohne Credit heraus (skipped: Grund je
 *  Titel); scheitert die Veroeffentlichung als Ganzes, steht der Grund in abort. Keine Anbieter-Anfrage. */
export function preflight({ baseline, todo, now }) {
  const binding = calendarBinding(baseline.calendar), calendarSha = new Map([...binding].filter(([, b]) => b.ok).map(([mic, b]) => [mic, b.sha]));
  const bySec = new Map(baseline.catalog.securities.map((s) => [s.securityId, s])), skipped = new Map();
  for (const t of todo) {
    const s = bySec.get(t.securityId), why = titleBlocker(s, baseline.series.get(t.securityId), baseline.long.get(t.securityId), binding);
    if (why) skipped.set(t.securityId, why);
  }
  // Ohne Fuellung: die Veroeffentlichung muss die Tore schon so bestehen (sonst scheitert jeder Lauf am Ende).
  const gate = (fills) => { try { return mergeFill({ baseline, fills, now, calendarSha }); } catch (e) { return { failure: String(e.message), failed: new Map(), harmed: [] }; } };
  const bare = gate(new Map());
  if (bare.failure) return { abort: "PREFLIGHT_PUBLICATION_GATE:" + bare.failure, skipped, calendarSha, binding };
  const probes = new Map();
  for (const t of todo) {
    if (skipped.has(t.securityId)) continue;
    const plan = probePlan(baseline.long.get(t.securityId), t.mic);
    if (plan.filledDates.length) probes.set(t.securityId, { ...plan, companyKey: t.companyKey, fiscalResponseSha256: hash(["PREFLIGHT_PROBE"]) });
  }
  for (let round = 0; round < 3; round++) {
    const m = gate(probes);
    for (const [id, why] of m.failed) { skipped.set(id, "PREFLIGHT_FILL_REJECTED:" + why); probes.delete(id); }
    for (const h of m.harmed) { skipped.set(h.securityId, "PREFLIGHT_WOULD_BLOCK:" + h.reasons.join("+")); probes.delete(h.securityId); }
    if (m.failure) return { abort: "PREFLIGHT_PUBLICATION_GATE:" + m.failure, skipped, calendarSha, binding };
    if (!m.failed.size && !m.harmed.length) break;
    if (round === 2) return { abort: "PREFLIGHT_NOT_STABLE", skipped, calendarSha, binding };
  }
  return { abort: null, skipped, calendarSha, binding, probed: probes.size };
}
const countBy = (m) => [...m.values()].reduce((o, r) => bump(o, r.split(":")[0]), {});

/* ------------------------------------------------------------------ Lauf */
/** call(companyKey) -> {body}|{error}|{skipped}; ledger {used,budget,fatal}. Gibt Bericht (nur Zaehlungen) zurueck. */
export async function run(opts) {
  const { ledger, now = new Date().toISOString(), mode = "incremental" } = opts;
  try { return await runFill(opts); }
  catch (e) {
    // Credits eines gescheiterten Laufs gehen nicht verloren: main schreibt sie mit --ledger-out, der Workflow traegt sie nach.
    e.ledger = { at: now, mode, credits: ledger?.used || 0, calls: ledger?.calls || 0, failure: String(e.message).slice(0, 200) };
    throw e;
  }
}
async function runFill({ root = ROOT, out, call, ledger, mode = "incremental", scope = "all", tickers = null, now = new Date().toISOString(), monthlyCap = RULES.monthlyCap, dryRun = false, log = () => {}, baseline: given = null }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  checkRights(root);
  // given: nur Tests (eine im Speicher veraenderte Veroeffentlichung); sonst die hash-gebundene aus `out`.
  const baseline = given ?? await loadBaseline(root, resolve(out));
  const today = now.slice(0, 10), month = today.slice(0, 7);
  const prevFill = baseline.manifest.fill || {};
  const state = structuredClone(prevFill.titles || {}), marketDays = structuredClone(prevFill.marketDays || {}), creditsByMonth = { ...(prevFill.creditsByMonth || {}) };
  const recordedFailedRuns = [...(prevFill.recordedFailedRuns || [])], failedRuns = [];
  for (const f of UNRECORDED_FAILED_RUNS) if (!recordedFailedRuns.includes(f.runId)) { creditsByMonth[f.at.slice(0, 7)] = (creditsByMonth[f.at.slice(0, 7)] || 0) + f.credits; recordedFailedRuns.push(f.runId); failedRuns.push({ ...f }); }
  const overrides = existsSync(join(root, KEYS_REL)) ? (JSON.parse(readFileSync(join(root, KEYS_REL), "utf8")).keys || {}) : {};
  const planned = selectTitles({ catalog: baseline.catalog, long: baseline.long, state, overrides, mode, scope, tickers, today });
  // Gemeinsamer Monatsdeckel mit dem Fiscal-Preisweg (manifest.fiscalSource.creditsByMonth, Owner 20.12.2026).
  const spentOwn = creditsByMonth[month] || 0, spent = spentOwn + (baseline.manifest.fiscalSource?.creditsByMonth?.[month] || 0);
  ledger.budget = Math.max(0, Math.min(ledger.budget, monthlyCap - spent));
  // 0) Vorpruefung ohne Anbieter: nur Titel, deren Fuellung die Freigabe-Tore bestehen wuerde, werden abgerufen.
  const pre = preflight({ baseline, todo: planned, now });
  const todo = planned.filter((t) => !pre.skipped.has(t.securityId));
  const report = { version: VERSION, now, mode, scope, tickers, planned: todo.length, budget: ledger.budget, monthSpentBefore: spent, fetched: 0, notFound: [], errors: [], skipped: [],
    titlesFilled: 0, daysFilled: 0, daysFilled1Y: 0, refused: {}, refusedTitles: {}, remaining: null, newlyBlocked: [], rows: [],
    preflight: { selected: planned.length, passed: todo.length, skipped: countBy(pre.skipped), probed: pre.probed ?? 0, abort: pre.abort, calendar: Object.fromEntries([...pre.binding].map(([mic, b]) => [mic, b.ok ? (b.viaPublishedEntry ? "PUBLISHED_ENTRY_REPRODUCED" : "CURRENT") : b.reason])) },
    recordedFailedRuns: failedRuns.map((f) => f.runId) };
  for (const [k, n] of Object.entries(report.preflight.skipped)) bump(report.refusedTitles, "PREFLIGHT_" + k.replace(/^PREFLIGHT_/, ""), n);
  for (const [id, why] of pre.skipped) state[id] = { ...(state[id] || {}), preflight: { checkedAt: today, status: why } };
  if (pre.abort) throw Error(pre.abort);
  if (dryRun) { report.plan = todo.map((t) => ({ ticker: t.ticker, companyKey: t.companyKey, reason: t.reason, openDays: t.openDays })); return report; }
  // 1) Abruf: Fiscal-Reihen nur im Speicher.
  const fetched = new Map();
  for (const t of todo) {
    if (ledger.fatal) break;
    if (ledger.used + 1 > ledger.budget) { report.skipped.push(t.ticker); continue; }
    const r = await call(t.companyKey);
    if (r.skipped) { report.skipped.push(t.ticker); continue; }
    if (r.error) {
      const nf = /not.?found/i.test(String(r.error.code) + " " + String(r.error.message));
      (nf ? report.notFound : report.errors).push({ ticker: t.ticker, companyKey: t.companyKey, code: r.error.code || r.error.status || null });
      state[t.securityId] = { ...(state[t.securityId] || {}), companyKey: t.companyKey, checkedAt: today, checkedThrough: baseline.long.get(t.securityId).points.at(-1)[0], status: nf ? "FISCAL_NOT_FOUND" : "FISCAL_ERROR" };
      continue;
    }
    const f = fiscalBars(r.body);
    fetched.set(t.securityId, { ...f, companyKey: t.companyKey, responseSha256: hash(r.body), mic: t.mic });
    report.fetched++;
    log(`${t.ticker} ${t.companyKey}: ${f.bars.size} Fiscal-Tage, Credits ${ledger.used}`);
  }
  creditsByMonth[month] = spentOwn + ledger.used;
  // 2) Marktweite Tage: Marketstack-Fehlanteil aus allen Titeln, Fiscal-Zaehlung aus den Abrufen (kumuliert ueber Laeufe).
  const msShare = marketstackMissingShare(baseline.catalog.securities.map((s) => ({ mic: s.listings[0].mic, points: baseline.long.get(s.securityId).points })));
  const isMarketWide = (mic, d, min) => (msShare.get(mic)?.get(d) || 0) >= min;
  for (const [id, f] of fetched) {
    if (!f.bars.size) continue;
    const pts = baseline.long.get(id).points, dates = [...f.bars.keys()].sort(), lo = dates[0] > pts[0][0] ? dates[0] : pts[0][0], hi = dates.at(-1) < pts.at(-1)[0] ? dates.at(-1) : pts.at(-1)[0];
    if (lo > hi) continue;
    const have = new Set(pts.map((p) => p[0]));
    for (const { date } of Calendar.sessions(f.mic, lo, hi)) {
      if (have.has(date) || !isMarketWide(f.mic, date, RULES.closureMarketstackShare)) continue;
      const m = marketDays[f.mic] || (marketDays[f.mic] = {}), c = m[date] || (m[date] = { checked: 0, has: 0, status: "UNDECIDED" });
      if (c.status === "OPEN" || c.status === "CLOSED") continue;
      c.checked++; if (f.bars.has(date)) c.has++;
    }
  }
  for (const m of Object.values(marketDays)) for (const c of Object.values(m)) if (c.status !== "OPEN" && c.status !== "CLOSED") c.status = marketDayStatus(c);
  // 2b) Kapitalmassnahmen aus derselben Fiscal-Antwort (0 zusaetzliche Credits); nur Zaehlungen im Bericht.
  const actions = new Map();
  report.actions = { titlesChecked: 0, titlesWithSplits: 0, splits: 0, dividends: 0, status: {}, rejected: {} };
  for (const s of baseline.catalog.securities) {
    const f = fetched.get(s.securityId); if (!f || !f.bars.size) continue;
    if (f.currency && f.currency !== s.listings[0].currency) continue;
    const long = baseline.long.get(s.securityId);
    const r = Adjust.derive({ points: long.points, fiscal: f.bars, excluded: new Set(long.provenance?.fill?.dates || []) });
    bump(report.actions.status, r.status);
    for (const [k, n] of Object.entries(r.rejected)) bump(report.actions.rejected, k, n);
    if (r.status !== "CHECKED") continue;
    const splits = r.events.filter((e) => e.kind === "SPLIT").length, dividends = r.events.length - splits;
    report.actions.titlesChecked++; report.actions.splits += splits; report.actions.dividends += dividends; if (splits) report.actions.titlesWithSplits++;
    actions.set(s.securityId, { record: Adjust.record(r, now), summary: { checkedAt: today, status: r.status, splits, dividends } });
  }
  // 3) Fuellplaene.
  const fills = new Map();
  for (const s of baseline.catalog.securities) {
    const f = fetched.get(s.securityId); if (!f) continue;
    const l = s.listings[0], long = baseline.long.get(s.securityId), one = baseline.series.get(s.securityId), prev = state[s.securityId] || {};
    const rec = { companyKey: f.companyKey, checkedAt: today, checkedThrough: long.points.at(-1)[0], fiscalDays: f.bars.size };
    const refuseTitle = (reason) => { bump(report.refusedTitles, reason); state[s.securityId] = { ...rec, status: reason, filledTotal: prev.filledTotal || 0 }; };
    if (!f.bars.size) { refuseTitle("FISCAL_EMPTY"); continue; }
    if (f.currency && f.currency !== l.currency) { refuseTitle("CURRENCY_MISMATCH"); continue; }
    // Reproduzierbarkeit der Fenster und Kalenderbindung prueft preflight() vor dem Abruf.
    const idSha = l.discoverDisplay.ranges["1Y"].identityQuarantineDatesSha256;
    const annotated = new Set([...(l.discoverChart.ranges.MAX.annotations || []), ...(l.discoverChart.annotations || [])].map((a) => a.date).filter(Boolean));
    const dayStatus = (d) => marketDays[l.mic]?.[d]?.status || (isMarketWide(l.mic, d, RULES.closureMarketstackShare) ? "UNDECIDED" : "NORMAL");
    const plan = planTitle({ long, mic: l.mic, fiscal: f.bars, dayStatus, identityProtected: idSha !== EMPTY_IDENTITY, marketWide: (d) => isMarketWide(l.mic, d, RULES.identityMarketWideShare), annotated });
    for (const [k, n] of Object.entries(plan.refused)) bump(report.refused, k, n);
    plan.companyKey = f.companyKey; plan.fiscalResponseSha256 = f.responseSha256;
    if (plan.filledDates.length) fills.set(s.securityId, plan);
    state[s.securityId] = { ...rec, status: plan.filledDates.length ? "FILLED" : "NOTHING_FILLABLE", filledLastRun: plan.filledDates.length, filledTotal: (prev.filledTotal || 0) + plan.filledDates.length,
      refusedDays: Object.values(plan.refused).reduce((a, b) => a + b, 0) - (plan.refused.NOT_A_SOURCE_GAP || 0) };
  }
  for (const [id, a] of actions) state[id] = { ...(state[id] || {}), adjustment: a.summary };
  // 4) Merge, Beweiskette, Freigabe. Ein Titel, dessen Neubau scheitert oder den die Fuellung sperren wuerde, bleibt
  //    ungefuellt (Grund im Titelstand); nur ein Scheitern der ganzen Veroeffentlichung bricht ab.
  let merged;
  for (let round = 0; ; round++) {
    merged = mergeFill({ baseline, fills, now, calendarSha: pre.calendarSha });
    const drop = [...[...merged.failed].map(([id, why]) => [id, "FILL_REJECTED:" + why]), ...merged.harmed.map((h) => [h.securityId, "FILL_WOULD_BLOCK"])];
    for (const [id, why] of drop) { fills.delete(id); bump(report.refusedTitles, why.split(":")[0]); state[id] = { ...(state[id] || {}), status: why, filledLastRun: 0 }; }
    if (merged.failure) throw Error(merged.failure);
    if (!drop.length) break;
    if (round >= 2) throw Error("FILL_MERGE_NOT_STABLE");
  }
  // Kapitalmassnahmen in die Reihen (auch ungefuellter Titel); Punkte und Segmente bleiben unveraendert.
  for (const [id, a] of actions) {
    const one = merged.files.series.get(id) || baseline.series.get(id), long = merged.files.long.get(id) || baseline.long.get(id);
    merged.files.series.set(id, withActions(one, a.record));
    merged.files.long.set(id, withActions(long, a.record));
  }
  report.jumps = jumpSummary(baseline, merged.files.long);
  report.rows = merged.rows;
  report.titlesFilled = merged.rows.length;
  report.daysFilled = merged.rows.reduce((n, r) => n + r.filled, 0);
  report.daysFilled1Y = merged.rows.reduce((n, r) => n + r.filled1Y, 0);
  report.newlyBlocked = merged.newlyBlocked;
  report.credits = ledger.used; report.fatal = ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null;
  const runs = [...(prevFill.runs || []), { at: now, mode, scope, planned: todo.length, fetched: report.fetched, credits: ledger.used, titlesFilled: report.titlesFilled, daysFilled: report.daysFilled, refused: report.refused, refusedTitles: report.refusedTitles, notFound: report.notFound.length, errors: report.errors.length }].slice(-20);
  const fillState = { kind: "FISCAL_CLOSE_GAP_FILL", version: VERSION, provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", rightsRef: "core/rights/fiscal-display.json", method: "RATIO_BRIDGED_CLOSE", closeOnly: true, rules: RULES,
    evaluatedAt: now, creditsByMonth, marketDays, titles: Object.fromEntries(Object.entries(state).sort(([a], [b]) => a.localeCompare(b))), runs: [...failedRuns, ...runs].sort((a, b) => a.at.localeCompare(b.at)).slice(-20), recordedFailedRuns,
    // Stand der Rueckverlaengerung (europe-close-extend.mjs) bleibt erhalten.
    ...(prevFill.extension ? { extension: prevFill.extension } : {}) };
  report.remaining = remainingGaps(baseline, merged);
  // Ein gefuellter Titel darf durch die Fuellung nie gesperrt werden (oben schon herausgenommen; hier nur die Schranke).
  const harmed = merged.newlyBlocked.filter((id) => fills.has(id));
  if (harmed.length) throw Error("FILL_WOULD_BLOCK:" + harmed.slice(0, 5).join(","));
  await writeFill({ root, out, baseline, merged, fillState, now });
  return report;
}

/** Verbliebene Quellluecken (Regelkalender-Sitzungen) im 1Y-Fenster und in der ganzen Reihe, ueber alle freigegebenen Titel. */
export function remainingGaps(baseline, merged) {
  let days1Y = 0, daysMax = 0, titles1Y = 0;
  for (const s of baseline.catalog.securities) {
    if (s.listings[0].discoverPublication?.status === "BLOCKED") continue;
    const long = merged.files.long.get(s.securityId) || baseline.long.get(s.securityId);
    const gaps = sourceGaps(long.points, long.segments, s.listings[0].mic, extensionEnd(long)).filter((g) => g.sourceBreak);
    const cut = yearBefore(long.points.at(-1)[0]);
    const n1 = gaps.reduce((n, g) => n + g.missing.filter((d) => d > cut).length, 0);
    daysMax += gaps.reduce((n, g) => n + g.missing.length, 0); days1Y += n1; if (n1) titles1Y++;
  }
  return { days1Y, titlesWithGaps1Y: titles1Y, daysMax };
}

export function markdown(r) {
  const L = [`# Europa-Kurslücken aus Fiscal.ai (${r.now})`, "",
    `Modus ${r.mode}${r.tickers ? ` (${r.tickers.join(", ")})` : ` (${r.scope})`}. Credits: ${r.credits ?? 0} von ${r.budget} (Monat vorher ${r.monthSpentBefore})${r.fatal ? `, **Abbruch ${r.fatal}**` : ""}.`,
    `Geplant ${r.planned}, abgerufen ${r.fetched}, nicht gefunden ${r.notFound.length}, Fehler ${r.errors.length}, wegen Budget offen ${r.skipped.length}.`, "",
    `- Titel gefüllt: **${r.titlesFilled}**, Tage gefüllt: **${r.daysFilled}** (davon im 1-Jahres-Fenster ${r.daysFilled1Y})`,
    `- Tage verweigert: ${Object.entries(r.refused).filter(([k]) => k !== "NOT_A_SOURCE_GAP").map(([k, v]) => `${k} ${v}`).join(", ") || "keine"}`,
    `- Titel verweigert: ${Object.entries(r.refusedTitles).map(([k, v]) => `${k} ${v}`).join(", ") || "keine"}`,
    r.preflight ? `- Vorprüfung ohne Abruf: ${r.preflight.selected} ausgewählt, ${r.preflight.passed} abgerufen, übersprungen ${Object.entries(r.preflight.skipped).map(([k, v]) => `${k} ${v}`).join(", ") || "keine"}` : "",
    r.remaining ? `- Verbleibende Lücken (alle freigegebenen Titel): 1 Jahr ${r.remaining.days1Y} Tage bei ${r.remaining.titlesWithGaps1Y} Titeln, ganze Reihe ${r.remaining.daysMax} Tage` : "",
    r.actions ? `- Kapitalmaßnahmen: ${r.actions.titlesChecked} Titel geprüft, ${r.actions.splits} Splits bei ${r.actions.titlesWithSplits} Titeln, ${r.actions.dividends} Dividenden; verworfen: ${Object.entries(r.actions.rejected).map(([k, v]) => `${k} ${v}`).join(", ") || "keine"}` : "",
    r.jumps ? `- Kurssprünge über Faktor ${JUMP_FACTOR} (unbereinigt → bereinigt): ${r.jumps.series} → ${r.jumps.seriesAfter} Reihen` : "",
    ...(r.jumps ? r.jumps.rows.filter((x) => x.splits.length).map((x) => `  - ${x.securityId}: ${x.splits.map((e) => `${e.date} ${e.ratio}`).join(", ")} (Sprünge ${x.before} → ${x.after})`) : []),
    "", "Nur Zählungen, Daten und Faktoren; keine Fiscal-Kurse oder Rohdaten im Bericht (core/rights/fiscal-display.json)."];
  return L.filter((x) => x !== null).join("\n") + "\n";
}

/** Traegt die Credits eines gescheiterten Laufs in manifest.fill nach (Erzeuger; keine Anbieter-Anfrage, nur das
 *  Manifest aendert sich). entry: {runId, at, mode, credits, failure}; je runId nur einmal. */
export async function recordFailedRun({ root = ROOT, out, entry }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  if (!entry || !/^\d+$/.test(String(entry.runId || "")) || !Number.isSafeInteger(entry.credits) || entry.credits < 0 || !Number.isFinite(Date.parse(entry.at))) throw Error("INVALID_FAILED_RUN_ENTRY");
  const output = resolve(out);
  if (output.startsWith(resolve(root) + "/") && output !== resolve(root, OUT_REL)) throw Error("OWNED_OUTPUT_PATH_REQUIRED");
  const baseline = await loadBaseline(root, output), manifest = structuredClone(baseline.manifest), fill = manifest.fill || (manifest.fill = { kind: "FISCAL_CLOSE_GAP_FILL", version: VERSION, provider: "FISCAL_AI" });
  const recorded = fill.recordedFailedRuns || [];
  if (recorded.includes(String(entry.runId)) || !entry.credits) return { recorded: false, credits: entry.credits };
  const month = new Date(entry.at).toISOString().slice(0, 7), row = { runId: String(entry.runId), at: new Date(entry.at).toISOString(), mode: String(entry.mode || ""), credits: entry.credits, failure: String(entry.failure || "").slice(0, 200) };
  fill.creditsByMonth = { ...(fill.creditsByMonth || {}), [month]: ((fill.creditsByMonth || {})[month] || 0) + entry.credits };
  fill.recordedFailedRuns = [...recorded, row.runId];
  fill.runs = [...(fill.runs || []), row].sort((a, b) => a.at.localeCompare(b.at)).slice(-20);
  Isolation.verify(manifest, baseline.catalog, sha);
  const bytes = JSON.stringify(manifest) + "\n";
  if (bytes.includes("FIRECRAWL_API_KEY") || bytes.includes("/workspace/")) throw Error("PRIVATE_EVIDENCE_DISCLOSURE");
  await writeFile(join(output, "manifest.json"), bytes);
  return { recorded: true, month, credits: entry.credits, monthTotal: fill.creditsByMonth[month] };
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

async function main() {
  const root = resolve(arg("root", ROOT));
  const out = resolve(arg("out", join(root, OUT_REL)));
  if (arg("record-failed")) {
    // Nachtrag der Credits eines gescheiterten Laufs (Datei von --ledger-out); fehlt die Datei, gab es nichts zu buchen.
    if (!existsSync(resolve(arg("record-failed")))) { console.log("Kein Credit-Nachtrag (keine Ledger-Datei)"); return; }
    const entry = { ...JSON.parse(readFileSync(resolve(arg("record-failed")), "utf8")), runId: arg("run-id") };
    const r = await recordFailedRun({ root, out, entry });
    console.log(r.recorded ? `Credits nachgetragen: ${r.credits} (Monat ${r.month} jetzt ${r.monthTotal})` : "Kein Credit-Nachtrag (schon gebucht oder 0 Credits)");
    return;
  }
  const mode = arg("mode", "incremental");
  if (!["incremental", "sample"].includes(mode)) throw Error("--mode=incremental|sample");
  const scope = arg("scope", "all");
  if (!["dax", "indices", "xetr", "all"].includes(scope)) throw Error("--scope=dax|indices|xetr|all");
  const tickers = mode === "sample" && arg("tickers") ? arg("tickers").split(",").map((x) => x.trim()).filter(Boolean) : null;
  if (mode === "sample" && !tickers?.length) throw Error("--mode=sample braucht --tickers=");
  const budget = Number(arg("budget", "50"));
  if (!(budget > 0 && budget <= RULES.budgetHardCap)) throw Error(`--budget zwischen 1 und ${RULES.budgetHardCap}`);
  const monthlyCap = Number(arg("monthly-cap", String(RULES.monthlyCap)));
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
  try { rep = await run({ root, out, call, ledger, mode, scope, tickers, now, monthlyCap, dryRun, log: (s) => console.log(s) }); }
  catch (e) {
    if (e.ledger && arg("ledger-out") && e.ledger.credits > 0) await writeFile(resolve(arg("ledger-out")), JSON.stringify(e.ledger) + "\n");
    if (e.ledger) console.error(`Abbruch nach ${e.ledger.credits} Credits: ${e.ledger.failure}`);
    throw e;
  }
  if (dryRun) {
    const p = rep.preflight;
    console.log(`Vorpruefung: ${p.selected} ausgewaehlt, ${p.passed} bestehen, uebersprungen ${JSON.stringify(p.skipped)}, Kalender ${JSON.stringify(p.calendar)}.`);
    console.log(`Plan: ${rep.planned} Titel, hoechstens ${Math.min(rep.planned, rep.budget)} Credits (Budget ${rep.budget}, Monat bisher ${rep.monthSpentBefore}).`);
    for (const t of rep.plan) console.log(`  ${t.ticker} ${t.companyKey} ${t.reason} offen ${t.openDays}`);
    return;
  }
  const md = markdown(rep);
  if (arg("report")) await writeFile(resolve(arg("report")), md);
  console.log(md);
  if (ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
