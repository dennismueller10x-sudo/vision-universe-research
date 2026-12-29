#!/usr/bin/env node
/* Europa-Kursluecken aus Marketstack selbst (Owner 21.12.2026: Marketstack ist DIE Kursquelle; Fiscal nur fuer den Rest).
 *
 * Fuer jeden veroeffentlichten Titel mit fehlenden Sitzungen im Analysefenster (POLICY.horizonWeeks: Elliott 160 Wochen,
 * Quant 253 und Technical 260 Sitzungen) oder mit Kursspruengen ueber Faktor 1,8 in diesem Fenster:
 *   a) Wiederabruf der Heimatlinie (/eod, ein Credit je Titel und Seite) ueber den Lueckenzeitraum. Liefert Marketstack
 *      den Tag inzwischen, wird er uebernommen (byVenue = Heimat-MIC).
 *   b) Fehlt er weiter: Schluss desselben Titels an einem anderen Handelsplatz bei Marketstack (DE: XFRA, XSTU, XMUN;
 *      Euro-Heimatboersen ausserhalb Deutschlands: XETR, XFRA; andere Waehrungen: keiner). Ein Ersatzsymbol gilt nur,
 *      wenn der Anbieter genau die ISIN des Titels meldet (/tickerslist, sonst /tickers/{symbol}).
 *      Nur fuer die fehlenden Tage, umgerechnet wie die Fiscal-Fuellung (europe-close-fill.mjs#bridgeGap: Verhaeltnis an
 *      den echten Nachbartagen A und B, geometrisch interpoliert; verweigert bei |rB/rA - 1| > 2 %, Schritt > 50 %,
 *      fehlendem Anker). Gekennzeichnet wie die bestehenden Fill-Tage (provenance.fill.dates, closeOnly), der Platz steht
 *      in provenance.fill.marketstack.byVenue, das Symbol in .symbols.
 *   c) Kein Handel: ein Tag, den weder die Heimatlinie noch ein geprueftes Ersatzsymbol mit Umsatz fuehrt, der kein
 *      marktweiter Ausfall ist (< 50 % der Titel des Platzes fehlen) und einen Nebenwert ohne Indexmitgliedschaft
 *      betrifft, steht in provenance.noTrade.dates (kein Punkt, nichts erfunden). Technical und Elliott
 *      (core/europe-analysis-input.js) zaehlen ihn nicht als fehlend; der letzte Schluss gilt fort.
 *   d) Kursspruenge (Faktor > 1,8 wie Quant): Marketstack-split_factor am Sprungtag, plausibel zum Sprung -> SPLIT in
 *      corporateActions (method MARKETSTACK_EOD_SPLIT_FACTOR, angewendet ueber return-series.js#splitFactors, ADR-002);
 *      derselbe Sprung am Ersatzplatz (Verhaeltnis auf 10 % gleich) -> CONFIRMED_MARKET_MOVE in provenance.priceJumps;
 *      weicht der wieder abgerufene Schluss am Sprungtag um > 2 % ab -> PROVIDER_CLOSE_DIFFERS (nur Bericht).
 *
 * Budget: createEuropeBudget je Abschnitt (privat, ausserhalb des Repos), Summe <= --max-credits (Owner 21.12.2026:
 * hoechstens 20.000), Kontingentreserve QUOTA_POLICY.minRemaining (5.000) aus den Antwortkoepfen. Rohantworten bleiben im
 * privaten Verzeichnis des Laufs; committet werden nur die Anzeige-Reihen und Zaehlungen (manifest.marketstackFill).
 *
 *   node scripts/marketstack/europe-gap-venue-fill.mjs --dry-run            # Plan ohne Anbieter
 *   node scripts/marketstack/europe-gap-venue-fill.mjs --probe --out=DIR    # Probefuellung ohne Anbieter (Beweiskette)
 *   MARKETSTACK_API_KEY=... node scripts/marketstack/europe-gap-venue-fill.mjs --private-dir=/tmp/x --max-credits=20000
 */
import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBaseline, collect, usageLedger, QUOTA_POLICY, isFiscalCloseSource } from "./europe-discover-refresh.mjs";
import { createEuropeBudget } from "./europe-credits.mjs";
import { privateRoot } from "./europe-ingestion.mjs";
import { sourceGaps, extensionEnd, bridgeGap, rebuildSegments, mergeFill, writeFill, preflight, marketstackMissingShare, RULES as FILL_RULES, VERSION as FILL_VERSION, OUT_REL } from "../firecrawl/europe-close-fill.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Calendar = require("../../core/europe-exchange-calendar.js");
const Adjust = require("../../core/europe-price-adjustment.js");
const { createAuditAdapter } = require("../../providers/marketstack/audit-adapter.js");

export const VERSION = "europe-gap-venue-fill-1";
export const POLICY = Object.freeze({
  horizonWeeks: 175, maxGapSessions: 400, maxCreditsHardCap: 20000, defaultMaxCredits: 5000, maxPages: 2,
  noTradeMarketWideShare: 0.5, jumpFactor: 1.8, jumpVenueTolerance: 0.1, splitTolerance: 1.25, maxSymbolsChecked: 3, discoveryCreditsPerTitle: 12,
  venues: Object.freeze({ XETR: ["XFRA", "XSTU", "XMUN"], XPAR: ["XETR", "XFRA"], XAMS: ["XETR", "XFRA"], XBRU: ["XETR", "XFRA"], XMIL: ["XETR", "XFRA"],
    XMAD: ["XETR", "XFRA"], XLIS: ["XETR", "XFRA"], XHEL: ["XETR", "XFRA"], XWBO: ["XETR", "XFRA"] }),
});
const FATAL = ["authError", "quotaExceeded", "budgetExceeded", "EUROPE_RUN_BUDGET_EXCEEDED", "budgetReservationFailed", "accountingPersistenceFailed", "responsePersistenceFailed", "notConfigured", "entitlementRestricted"];
const DAY = 86400000;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const hash = (v) => sha(JSON.stringify(v));
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };
const num = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

/* ------------------------------------------------------------------ Auswahl (rein) */
/** Kursspruenge ueber POLICY.jumpFactor auf der splitbereinigten Reihe ab `from`. */
export function jumpsFrom(long, from) {
  const pts = Adjust.adjust(long.points, null, long.corporateActions).points, out = [];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] < from) continue;
    const r = pts[i][1] / pts[i - 1][1];
    if (r > POLICY.jumpFactor || r < 1 / POLICY.jumpFactor) out.push({ date: pts[i][0], prev: pts[i - 1][0], factor: Math.round(r * 1e4) / 1e4 });
  }
  return out;
}
/** Fehlende Regelkalender-Sitzungen der Reihe ab `from` (alle Luecken, nicht nur Quellbrueche). */
export function missingFrom(points, mic, from) {
  if (!points.length) return [];
  const have = new Set(points.map((p) => p[0])), lo = points[0][0] > from ? points[0][0] : from;
  if (lo > points.at(-1)[0]) return [];
  return Calendar.sessions(mic, lo, points.at(-1)[0]).map((x) => x.date).filter((d) => !have.has(d));
}
/** Titel mit Luecken oder Spruengen im Analysefenster und ihr Abruffenster (Anker A vor der ersten, B nach der letzten Luecke). */
export function selectTargets({ baseline, today, horizonWeeks = POLICY.horizonWeeks, tickers = null }) {
  const from = addDays(today, -7 * horizonWeeks), out = [];
  for (const s of baseline.catalog.securities) {
    const l = s.listings[0];
    if (l.discoverPublication?.status === "BLOCKED" || isFiscalCloseSource(s)) continue;
    if (tickers && !tickers.includes(s.ticker) && !tickers.includes(l.ticker)) continue;
    const long = baseline.long.get(s.securityId);
    if (!long?.points?.length) continue;
    const ext = extensionEnd(long), missing = missingFrom(long.points, l.mic, from).filter((d) => !ext || d > ext), jumps = jumpsFrom(long, from);
    if (!missing.length && !jumps.length) continue;
    const dates = [...missing, ...jumps.flatMap((j) => [j.prev, j.date])].sort();
    const before = long.points.filter((p) => p[0] < dates[0]).at(-1)?.[0] || dates[0], after = long.points.find((p) => p[0] > dates.at(-1))?.[0] || dates.at(-1);
    out.push({ securityId: s.securityId, ticker: l.ticker, mic: l.mic, isin: s.isin, name: s.name, currency: l.currency, providerSymbol: l.providerSymbol,
      listingId: l.listingId, liquid: (s.indexes || []).length > 0, missing: missing.length, jumps, from: addDays(before, -7), to: after });
  }
  return out.sort((a, b) => b.missing - a.missing || a.securityId.localeCompare(b.securityId));
}

/* ------------------------------------------------------------------ Fuellung (rein) */
/** Tagesschluesse einer /eod-Antwort; Volumen 0 = kein Handel (nicht als Schluss genutzt). */
export function barsOf(observations) {
  const closes = new Map(), zero = new Set(), split = new Map();
  for (const o of observations || []) {
    const n = o?.normalized || o, d = n?.tradingDate, c = num(n?.close);
    if (!d || !c) continue;
    if (n.volume === 0) { zero.add(d); continue; }
    closes.set(d, c);
    if (num(n.splitFactor) && n.splitFactor !== 1) split.set(d, n.splitFactor);
  }
  return { closes, zero, split };
}
/** Eine Quelle (Map Datum -> Schluss) ueber die Luecken einer Reihe legen (auch Luecken ohne Quellbruch). */
export function fillPass(long, mic, closes, ctx = {}) {
  const gaps = sourceGaps(long.points, long.segments, mic, extensionEnd(long)).filter((g) => !ctx.from || g.missing.some((d) => d >= ctx.from));
  const fills = [], refused = {};
  for (const gap of gaps) {
    const r = bridgeGap({ ...gap, sourceBreak: true }, { fiscal: closes, maxGapSessions: POLICY.maxGapSessions, identityProtected: ctx.identityProtected, marketWide: ctx.marketWide, annotated: ctx.annotated });
    for (const [k, n] of Object.entries(r.refused)) bump(refused, k, n);
    if (r.filled.length) fills.push({ gap, filled: r.filled });
  }
  const added = fills.flatMap((f) => f.filled);
  if (!added.length) return { long, added: [], refused };
  const points = [...long.points, ...added].sort((a, b) => a[0].localeCompare(b[0]));
  return { long: { ...long, points, segments: rebuildSegments(long.segments, points, fills) }, added: added.map((p) => p[0]).sort(), refused };
}
/** Fuellplan eines Titels aus Heimat-Wiederabruf und Ersatzplaetzen (in dieser Reihenfolge). sources: [{venue, closes}]. */
export function planVenues({ long, mic, sources, from, identityProtected = false, marketWide = null, annotated = null }) {
  let cur = long; const byVenue = {}, refused = {};
  for (const src of sources) {
    if (!src?.closes?.size) continue;
    const r = fillPass(cur, mic, src.closes, { from, identityProtected, marketWide, annotated });
    for (const [k, n] of Object.entries(r.refused)) bump(refused, k, n);
    if (r.added.length) { byVenue[src.venue] = [...(byVenue[src.venue] || []), ...r.added].sort(); cur = r.long; }
  }
  return { points: cur.points, segments: cur.segments, filledDates: Object.values(byVenue).flat().sort(), byVenue, refused };
}
/** Tage ohne Handel: an der Heimatlinie und an jedem geprueften Ersatzplatz kein Schluss mit Umsatz, kein marktweiter Ausfall. */
export function noTradeDates({ missing, home, alts, marketShare }) {
  if (!home || !alts.length) return [];
  const covered = (src, d) => d >= src.from && d <= src.to && !src.closes.has(d);
  return missing.filter((d) => covered(home, d) && alts.every((a) => covered(a, d)) && (marketShare(d) || 0) < POLICY.noTradeMarketWideShare);
}
/** Urteil je Kurssprung (rein). */
export function judgeJump(j, { published, home, alts }) {
  const sf = home?.split?.get(j.date);
  if (sf) {
    const k = j.factor * sf; // split_factor 2 = 2:1 (Kurs halbiert): Sprung * Faktor nahe 1
    if (k < POLICY.splitTolerance && k > 1 / POLICY.splitTolerance) return { verdict: "SPLIT", splitFactor: sf, venue: home.venue };
  }
  const hc = home?.closes.get(j.date), pc = published.get(j.date);
  if (hc && pc && Math.abs(hc / pc - 1) > 0.02) return { verdict: "PROVIDER_CLOSE_DIFFERS", venue: home.venue };
  for (const a of alts || []) {
    const x = a.closes.get(j.prev), y = a.closes.get(j.date);
    if (x && y && Math.abs((y / x) / j.factor - 1) <= POLICY.jumpVenueTolerance) return { verdict: "CONFIRMED_MARKET_MOVE", venue: a.venue };
  }
  return { verdict: "UNRESOLVED" };
}
/** Splits aus Marketstack in die Kapitalmassnahmen der Reihe (Punkte bleiben). */
export function withMarketstackSplits(file, splits, now) {
  if (!splits.length) return file;
  const first = file.points[0][0], last = file.points.at(-1)[0], add = splits.filter((e) => e.date > first && e.date <= last);
  if (!add.length) return file;
  const old = file.corporateActions && Array.isArray(file.corporateActions.events) ? file.corporateActions : null;
  const events = [...(old ? old.events.filter((e) => !(e.kind === "SPLIT" && add.some((a) => a.date === e.date))) : []),
    ...add.map((e) => ({ date: e.date, kind: "SPLIT", splitFactor: e.splitFactor, source: Adjust.MARKETSTACK_METHOD }))].sort((a, b) => a.date.localeCompare(b.date));
  return { ...file, corporateActions: old ? { ...old, events } : { version: Adjust.VERSION, method: Adjust.MARKETSTACK_METHOD, derivedAt: now, status: "CHECKED", events } };
}
/** Quelle fuer mergeFill (provenance.fill der Marketstack-Fuellung; ein frueherer Fiscal-Eintrag bleibt). */
export function marketstackSource(now) {
  const meta = () => ({ kind: "MARKETSTACK_VENUE_CLOSE_FILL", version: VERSION, provider: "MARKETSTACK", method: "RATIO_BRIDGED_CLOSE", closeOnly: true, evaluatedAt: now });
  return {
    meta,
    evidence: (plan) => ({ version: VERSION, provider: "MARKETSTACK", byVenue: Object.fromEntries(Object.entries(plan.byVenue).map(([k, v]) => [k, hash(v)])), responseSha256: plan.responseSha256 || null, filledDatesSha256: hash(plan.filledDates), rules: POLICY }),
    provFill: (old, dates, plan, points) => {
      const keep = new Set(points.map((p) => p[0])), byVenue = { ...(old?.marketstack?.byVenue || {}) };
      for (const [v, ds] of Object.entries(plan.byVenue)) byVenue[v] = [...new Set([...(byVenue[v] || []), ...ds])].sort();
      for (const v of Object.keys(byVenue)) { byVenue[v] = byVenue[v].filter((d) => keep.has(d)); if (!byVenue[v].length) delete byVenue[v]; }
      const marketstack = { kind: "MARKETSTACK_VENUE_CLOSE_FILL", version: VERSION, evaluatedAt: now, byVenue, symbols: { ...(old?.marketstack?.symbols || {}), ...(plan.symbols || {}) } };
      return old ? { ...old, dates, marketstack } : { ...meta(), dates, marketstack };
    },
  };
}

/* ------------------------------------------------------------------ Anbieter */
/** Ersatzsymbol je Titel und Platz: /tickerslist (Kuerzel, dann Name) und /tickers/{symbol}; nur bei gleicher ISIN. */
async function discoverVenues({ targets, apiKey, fetchImpl, privateDir, maxCredits, sleep, minRemaining, log }) {
  const found = new Map(), stats = { searches: 0, tickerChecks: 0, proven: 0, notFound: 0 };
  if (!targets.length || maxCredits < 1) return { found, requests: 0, reservedCredits: 0, stats, ...usageLedger().summary() };
  const out = privateRoot(privateDir);
  const budget = createEuropeBudget(join(out, "credits.json"), { maxCredits, targetCredits: maxCredits, hardCap: maxCredits, runId: "europe-gap-venue-discovery" }), usage = usageLedger();
  const api = createAuditAdapter({ apiKey, fetchImpl, sleep, sharedBudget: budget, maxCredits, maxRequests: maxCredits, maxRetries: 0, timeoutMs: 90000, cacheTtlMs: 0, minIntervalMs: fetchImpl ? 0 : 250, onResponse: async (r) => usage.record(r.usageHeaders, r.retrievedAt) });
  let stop = null;
  const guard = (n) => {
    if (usage.quotaRemaining !== null && usage.quotaRemaining - n < minRemaining) stop = stop || "QUOTA_RESERVE_REACHED";
    if (maxCredits - budget.status().estimatedCredits < n) stop = stop || "BUDGET";
    return !stop;
  };
  for (const t of targets) {
    if (stop) break;
    const base = String(t.providerSymbol || t.ticker || "").split(".")[0], word = (String(t.name || "").match(/[\p{L}][\p{L}\p{N}]{2,}/u) || [null])[0];
    for (const mic of POLICY.venues[t.mic] || []) {
      if (stop) break;
      let proven = null;
      for (const keyword of [...new Set([base, word].filter(Boolean))]) {
        if (proven || !guard(1)) break;
        const res = await api.searchTicker(keyword, { exchange: mic, maxPages: 1, limit: 100 }); stats.searches++;
        if (!res.ok) { if (FATAL.includes(res.reason)) stop = res.reason; continue; }
        const rows = (res.data || []).map((o) => o.normalized).filter((n) => n.providerTicker && (!n.providerExchange || n.providerExchange === mic));
        const direct = rows.find((n) => n.isin && n.isin === t.isin);
        if (direct) { proven = direct.providerTicker; break; }
        const lw = word ? word.toLowerCase() : null;
        const cand = [...new Set(rows.filter((n) => !n.isin && (n.providerTicker.split(".")[0] === base || (lw && String(n.name || "").toLowerCase().includes(lw)))).map((n) => n.providerTicker))];
        for (const symbol of cand.slice(0, POLICY.maxSymbolsChecked)) {
          if (!guard(1)) break;
          const r = await api.getTicker(symbol); stats.tickerChecks++;
          if (!r.ok) { if (FATAL.includes(r.reason)) { stop = r.reason; break; } continue; }
          const isins = [...new Set((r.observations || []).map((o) => o.normalized.isin).filter(Boolean))], mics = [...new Set((r.observations || []).map((o) => o.normalized.providerExchange).filter(Boolean))];
          if (isins.length === 1 && isins[0] === t.isin && (!mics.length || mics.includes(mic))) { proven = symbol; break; }
        }
      }
      if (proven) { stats.proven++; (found.get(t.securityId) || found.set(t.securityId, []).get(t.securityId)).push({ mic, symbol: proven }); }
      else stats.notFound++;
    }
  }
  const st = budget.status(); budget.close();
  log(`Ersatzplaetze: ${stats.proven} belegt, ${stats.notFound} ohne Symbol, ${st.requests} Anfragen`);
  return { found, requests: st.requests, reservedCredits: st.estimatedCredits, stats, stopped: stop, ...usage.summary() };
}

/* ------------------------------------------------------------------ Lauf */
export async function run({ root = ROOT, out, privateDir, apiKey = process.env.MARKETSTACK_API_KEY, fetchImpl, sleep, now = new Date().toISOString(), maxCredits = POLICY.defaultMaxCredits,
  minRemaining = QUOTA_POLICY.minRemaining, dryRun = false, probe = false, tickers = null, horizonWeeks = POLICY.horizonWeeks, log = (s) => console.log(s) }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  maxCredits = Number(maxCredits);
  if (!Number.isSafeInteger(maxCredits) || maxCredits < 1 || maxCredits > POLICY.maxCreditsHardCap) throw Error("INVALID_CREDIT_CAP");
  const baseline = await loadBaseline(root, resolve(out)), today = now.slice(0, 10), from = addDays(today, -7 * horizonWeeks);
  const targets = selectTargets({ baseline, today, horizonWeeks, tickers });
  const report = { version: VERSION, now, horizonFrom: from, targets: targets.length, missingDays: targets.reduce((n, t) => n + t.missing, 0), jumps: targets.reduce((n, t) => n + t.jumps.length, 0),
    credits: { reserved: 0, billed: 0, quotaRemaining: null }, home: { requested: 0, ok: 0, failed: {} }, venues: null, filled: { titles: 0, days: 0, byVenue: {} }, refused: {}, refusedTitles: {},
    noTrade: { titles: 0, days: 0 }, jumpVerdicts: {}, splitsAdded: 0, preflight: null, remaining: null, probe };
  // Vorpruefung ohne Anbieter (dieselbe wie die Fiscal-Fuellung): Titel ohne sicheren Neubau fuellen nichts.
  const pre = preflight({ baseline, todo: targets.map((t) => ({ securityId: t.securityId, mic: t.mic })), now });
  report.preflight = { abort: pre.abort, skipped: [...pre.skipped.values()].reduce((o, r) => bump(o, String(r).split(":")[0]), {}) };
  if (pre.abort) throw Error(pre.abort);
  const homeWorst = targets.length * POLICY.maxPages;
  report.plan = { homeRequestsWorst: homeWorst, maxCredits };
  if (dryRun) { log(`Plan: ${targets.length} Titel, ${report.missingDays} fehlende Sitzungen, ${report.jumps} Spruenge; Heimat-Wiederabruf hoechstens ${homeWorst} Credits, Deckel ${maxCredits}.`); return report; }
  if (!probe && homeWorst > maxCredits) throw Error("PLANNED_REQUESTS_EXCEED_CREDIT_CAP:" + homeWorst + ">" + maxCredits);

  const home = new Map(), alt = new Map(), symbols = new Map();
  const addCredits = (s) => { report.credits.reserved += s.reservedCredits || 0; if (typeof s.actualBilledCredits === "number") report.credits.billed += s.actualBilledCredits; if (s.quota?.remaining != null) report.credits.quotaRemaining = s.quota.remaining; };
  if (probe) {
    // Probe ohne Anbieter: geometrischer Mittelweg zwischen den echten Nachbarn (nur Beweiskette, nie committet).
    for (const t of targets) {
      const long = baseline.long.get(t.securityId), closes = new Map(long.points);
      for (const g of sourceGaps(long.points, long.segments, t.mic, extensionEnd(long))) { const span = g.ib - g.ia; g.missing.forEach((d, k) => closes.set(d, g.a[1] * Math.pow(g.b[1] / g.a[1], (k + 1) / span))); }
      home.set(t.securityId, { venue: t.mic, from: t.from, to: t.to, closes, zero: new Set(), split: new Map() });
    }
  } else {
    if (!privateDir) throw Error("PRIVATE_DIR_REQUIRED");
    if (!apiKey) throw Error("MARKETSTACK_API_KEY_NOT_CONFIGURED");
    // a) Heimatlinie wieder abrufen.
    const ops = targets.map((t) => ({ securityId: t.securityId, listing: { securityId: t.securityId, listingId: t.listingId, providerTicker: t.providerSymbol, mic: t.mic, currency: t.currency, isin: t.isin }, from: t.from, to: t.to }));
    report.home.requested = ops.length;
    if (ops.length) {
      const c = await collect({ operations: ops, apiKey, fetchImpl, privateDir: join(privateDir, "home"), maxCredits: homeWorst, sleep, minRemaining, maxPages: POLICY.maxPages, runId: "europe-gap-venue-home", hardCap: homeWorst });
      addCredits(c.summary);
      for (const t of targets) { const r = c.results.get(t.securityId); if (r?.ok) { report.home.ok++; home.set(t.securityId, { venue: t.mic, from: t.from, to: t.to, responseSha256: hash(r.responses.map((x) => x.sha256)), ...barsOf(r.observations) }); } else bump(report.home.failed, String(r?.reason || "MISSING").split(":")[0]); }
      if (c.summary.terminalReason) report.home.stopped = c.summary.terminalReason;
    }
    // b) Ersatzplaetze fuer Titel, bei denen danach noch Tage fehlen oder ein Sprung offen ist.
    const open = report.home.stopped ? [] : targets.filter((t) => (POLICY.venues[t.mic] || []).length).filter((t) => {
      const h = home.get(t.securityId), long = baseline.long.get(t.securityId);
      const after = h ? planVenues({ long, mic: t.mic, sources: [h], from }) : long;
      return missingFrom(after.points, t.mic, from).length || t.jumps.length;
    });
    const left = () => maxCredits - report.credits.reserved;
    const eodReserve = open.length * 2 * POLICY.maxPages;
    const disc = await discoverVenues({ targets: open, apiKey, fetchImpl, privateDir: join(privateDir, "venues"), maxCredits: Math.max(0, Math.min(left() - eodReserve, open.length * POLICY.discoveryCreditsPerTitle)), sleep, minRemaining, log });
    addCredits(disc);
    report.venues = { titles: open.length, ...disc.stats, stopped: disc.stopped || null, eodRequested: 0, eodOk: 0 };
    const ops2 = [];
    for (const t of open) for (const v of disc.found.get(t.securityId) || []) {
      symbols.set(t.securityId, { ...(symbols.get(t.securityId) || {}), [v.mic]: v.symbol });
      ops2.push({ securityId: t.securityId + "@" + v.mic, listing: { securityId: t.securityId, providerTicker: v.symbol, mic: v.mic, currency: t.currency, isin: t.isin }, from: t.from, to: t.to, venue: v.mic, id: t.securityId });
    }
    const worst2 = ops2.length * POLICY.maxPages;
    if (ops2.length && worst2 <= left()) {
      const c2 = await collect({ operations: ops2.map(({ venue, id, ...o }) => o), apiKey, fetchImpl, privateDir: join(privateDir, "venues-eod"), maxCredits: worst2, sleep, minRemaining, maxPages: POLICY.maxPages, runId: "europe-gap-venue-eod", hardCap: worst2 });
      addCredits(c2.summary);
      report.venues.eodRequested = ops2.length;
      for (const o of ops2) { const r = c2.results.get(o.securityId); if (!r?.ok) continue; report.venues.eodOk++; (alt.get(o.id) || alt.set(o.id, []).get(o.id)).push({ venue: o.venue, from: o.from, to: o.to, responseSha256: hash(r.responses.map((x) => x.sha256)), ...barsOf(r.observations) }); }
    } else if (ops2.length) report.venues.eodSkipped = "BUDGET";
  }

  // c) Plaene, kein Handel, Spruenge.
  const share = marketstackMissingShare(baseline.catalog.securities.map((s) => ({ mic: s.listings[0].mic, points: baseline.long.get(s.securityId).points })));
  const bySec = new Map(baseline.catalog.securities.map((s) => [s.securityId, s]));
  const fills = new Map(), extra = new Map(), state = {};
  for (const t of targets) {
    const l = bySec.get(t.securityId).listings[0], long = baseline.long.get(t.securityId);
    const h = home.get(t.securityId), alts = alt.get(t.securityId) || [];
    const identityProtected = l.discoverDisplay.ranges["1Y"].identityQuarantineDatesSha256 !== hash([]);
    const annotated = new Set([...(l.discoverChart.ranges.MAX.annotations || []), ...(l.discoverChart.annotations || [])].map((a) => a.date).filter(Boolean));
    const ms = share.get(t.mic) || new Map();
    const rec = { checkedAt: today, home: h ? "OK" : "NONE", venues: Object.keys(symbols.get(t.securityId) || {}), status: "NOTHING_FILLABLE" };
    let plan = null;
    if (!pre.skipped.has(t.securityId)) {
      plan = planVenues({ long, mic: t.mic, sources: [h, ...alts].filter(Boolean), from, identityProtected, marketWide: (d) => (ms.get(d) || 0) >= FILL_RULES.identityMarketWideShare, annotated });
      for (const [k, n] of Object.entries(plan.refused)) bump(report.refused, k, n);
      if (plan.filledDates.length) { plan.symbols = symbols.get(t.securityId) || {}; plan.responseSha256 = hash([h?.responseSha256 || null, ...alts.map((a) => a.responseSha256 || null)]); fills.set(t.securityId, plan); rec.status = "FILLED"; rec.filled = plan.filledDates.length; }
    } else rec.status = "PREFLIGHT:" + String(pre.skipped.get(t.securityId)).split(":")[0];
    const pts = plan?.filledDates.length ? plan.points : long.points;
    const nt = !t.liquid && !probe ? noTradeDates({ missing: missingFrom(pts, t.mic, from), home: h, alts, marketShare: (d) => ms.get(d) || 0 }) : [];
    const published = new Map(long.points), judged = probe ? [] : t.jumps.map((j) => ({ ...j, ...judgeJump(j, { published, home: h, alts }) }));
    for (const j of judged) bump(report.jumpVerdicts, j.verdict);
    const splits = judged.filter((j) => j.verdict === "SPLIT").map((j) => ({ date: j.date, splitFactor: j.splitFactor }));
    report.splitsAdded += splits.length;
    if (nt.length || judged.some((j) => j.verdict !== "UNRESOLVED")) extra.set(t.securityId, { noTrade: nt, venuesChecked: [t.mic, ...alts.map((a) => a.venue)], jumps: judged, splits });
    if (nt.length) { report.noTrade.titles++; report.noTrade.days += nt.length; rec.noTrade = nt.length; }
    if (judged.length) rec.jumps = judged.map((j) => j.date + ":" + j.verdict);
    state[t.securityId] = rec;
  }
  // d) Merge mit derselben Beweiskette wie die Fiscal-Fuellung; ein Titel, der scheitert oder gesperrt wuerde, bleibt.
  const source = marketstackSource(now);
  let merged;
  for (let round = 0; ; round++) {
    merged = mergeFill({ baseline, fills, now, calendarSha: pre.calendarSha, source });
    const drop = [...[...merged.failed].map(([id, why]) => [id, "FILL_REJECTED:" + why]), ...merged.harmed.map((x) => [x.securityId, "FILL_WOULD_BLOCK"])];
    for (const [id, why] of drop) { fills.delete(id); bump(report.refusedTitles, why.split(":")[0]); state[id] = { ...state[id], status: why }; }
    if (merged.failure) throw Error(merged.failure);
    if (!drop.length) break;
    if (round >= 2) throw Error("FILL_MERGE_NOT_STABLE");
  }
  for (const r of merged.rows) { report.filled.titles++; report.filled.days += r.filled; }
  for (const p of fills.values()) for (const [v, ds] of Object.entries(p.byVenue)) bump(report.filled.byVenue, v, ds.length);
  // Kein Handel, Spruenge und Splits in beide Reihen (Punkte bleiben unveraendert).
  for (const [id, x] of extra) {
    for (const kind of ["series", "long"]) {
      const file = merged.files[kind].get(id) || baseline[kind].get(id);
      const first = file.points[0][0], last = file.points.at(-1)[0], have = new Set(file.points.map((p) => p[0]));
      const prov = { ...file.provenance };
      const nt = x.noTrade.filter((d) => d >= first && d <= last && !have.has(d));
      if (nt.length) prov.noTrade = { kind: "NO_TRADE_ANY_VENUE", version: VERSION, provider: "MARKETSTACK", evaluatedAt: now, venuesChecked: x.venuesChecked,
        rule: "Kein Umsatz an der Heimatlinie und an jedem geprueften Ersatzplatz, kein marktweiter Ausfall, Nebenwert ohne Indexmitgliedschaft; der letzte Schluss gilt fort.",
        dates: [...new Set([...(file.provenance?.noTrade?.dates || []), ...nt])].filter((d) => d >= first && !have.has(d)).sort() };
      const js = x.jumps.filter((j) => j.date > first && j.date <= last && j.verdict !== "UNRESOLVED");
      if (js.length) {
        const keep = (file.provenance?.priceJumps?.events || []).filter((e) => !js.some((j) => j.date === e.date));
        prov.priceJumps = { version: VERSION, evaluatedAt: now, events: [...keep, ...js.map((j) => ({ date: j.date, factor: j.factor, verdict: j.verdict, venue: j.venue || null }))].sort((a, b) => a.date.localeCompare(b.date)) };
      }
      const next = withMarketstackSplits({ ...file, provenance: prov }, x.splits, now);
      if (JSON.stringify(next) !== JSON.stringify(file)) merged.files[kind].set(id, next);
    }
  }
  report.remaining = { titles: 0, days: 0 };
  for (const t of targets) {
    const f = merged.files.long.get(t.securityId) || baseline.long.get(t.securityId), nt = new Set(f.provenance?.noTrade?.dates || []);
    const m = missingFrom(f.points, t.mic, from).filter((d) => !nt.has(d));
    if (m.length) { report.remaining.titles++; report.remaining.days += m.length; }
  }
  const prev = baseline.manifest.marketstackFill || {};
  const runs = [...(prev.runs || []), { at: now, probe, targets: targets.length, credits: report.credits.reserved, billed: report.credits.billed, titlesFilled: report.filled.titles, daysFilled: report.filled.days, byVenue: report.filled.byVenue, noTradeDays: report.noTrade.days, jumpVerdicts: report.jumpVerdicts }].slice(-20);
  const creditsByMonth = { ...(prev.creditsByMonth || {}) }; creditsByMonth[today.slice(0, 7)] = (creditsByMonth[today.slice(0, 7)] || 0) + report.credits.reserved;
  const fillState = { kind: "MARKETSTACK_VENUE_CLOSE_FILL", version: VERSION, fillVersion: FILL_VERSION, provider: "MARKETSTACK", rules: POLICY, evaluatedAt: now, creditsByMonth, runs,
    titles: Object.fromEntries(Object.entries({ ...(prev.titles || {}), ...state }).sort(([a], [b]) => a.localeCompare(b))) };
  await writeFill({ root, out, baseline, merged, fillState, now, stateKey: "marketstackFill" });
  return report;
}

export function markdown(r) {
  const kv = (o) => Object.entries(o || {}).map(([k, v]) => `${k} ${v}`).join(", ") || "keine";
  return [`# Europa-Kurslücken aus Marketstack (${r.now})${r.probe ? " — Probe ohne Anbieter" : ""}`, "",
    `Analysefenster ab ${r.horizonFrom}: ${r.targets} Titel, ${r.missingDays} fehlende Sitzungen, ${r.jumps} Kurssprünge.`,
    `- Credits: reserviert ${r.credits.reserved}, abgerechnet ${r.credits.billed}, Kontingent danach ${r.credits.quotaRemaining ?? "unbekannt"}`,
    `- Heimat-Wiederabruf: ${r.home.ok} von ${r.home.requested}; Fehler ${kv(r.home.failed)}${r.home.stopped ? `; Abbruch ${r.home.stopped}` : ""}`,
    r.venues ? `- Ersatzplätze: ${r.venues.titles} Titel geprüft, ${r.venues.proven} Symbole belegt (ISIN), ${r.venues.notFound} ohne Symbol; /eod ${r.venues.eodOk} von ${r.venues.eodRequested}${r.venues.stopped ? `, Abbruch ${r.venues.stopped}` : ""}${r.venues.eodSkipped ? `, /eod übersprungen ${r.venues.eodSkipped}` : ""}` : "",
    `- Gefüllt: **${r.filled.titles} Titel, ${r.filled.days} Tage** (je Platz: ${kv(r.filled.byVenue)})`,
    `- Kein Handel (Nebenwerte, an keinem Platz gehandelt): ${r.noTrade.days} Tage bei ${r.noTrade.titles} Titeln`,
    `- Kurssprünge: ${kv(r.jumpVerdicts)}; Splits aufgenommen ${r.splitsAdded}`,
    `- Tage verweigert: ${kv(r.refused)}; Titel verweigert: ${kv(r.refusedTitles)}; Vorprüfung übersprungen: ${kv(r.preflight?.skipped)}`,
    r.remaining ? `- Verbleibend im Analysefenster: ${r.remaining.days} Tage bei ${r.remaining.titles} Titeln` : "",
    "", "Nur Zählungen; keine Kurse oder Rohantworten im Bericht."].filter(Boolean).join("\n") + "\n";
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : process.argv.includes(`--${name}`) ? true : def; }
async function main() {
  const root = resolve(arg("root", ROOT)), out = resolve(arg("out", join(root, OUT_REL)));
  const t = arg("tickers"), tickers = typeof t === "string" && t ? t.split(",").map((s) => s.trim()).filter(Boolean) : null;
  const r = await run({ root, out, privateDir: typeof arg("private-dir") === "string" ? resolve(arg("private-dir")) : null, maxCredits: Number(arg("max-credits", POLICY.defaultMaxCredits)),
    minRemaining: Number(arg("min-quota-remaining", QUOTA_POLICY.minRemaining)), dryRun: arg("dry-run") === true, probe: arg("probe") === true, tickers, now: arg("now", new Date().toISOString()) });
  if (!r.plan || arg("dry-run") !== true) { const md = markdown(r); if (typeof arg("report") === "string") await writeFile(resolve(arg("report")), md); console.log(md); }
  if (typeof arg("json") === "string") { await mkdir(dirname(resolve(arg("json"))), { recursive: true }); await writeFile(resolve(arg("json")), JSON.stringify(r) + "\n"); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
