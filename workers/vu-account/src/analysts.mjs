// Analysten-Ratings (Benzinga ueber Firecrawl Alexandria, Owner-Freigabe 22.12.2026).
//
// Benzinga Schedule C-1.1.0: Ratings nur im eingeloggten Produkt, keine Rohdaten weitergeben, kein KI-Training.
//   GET  /v1/analysts/<Ticker>             angemeldet: Spanne der Kursziele, Verteilung, letzte Aenderungen (aus den
//                                          Einzelmeldungen gerechnet; supabase/migrations/20261222120000_analyst_ratings.sql)
//   GET  /v1/internal/analysts/state       Betrieb: Monatszaehler und Stand (nur Zahlen)
//   POST /v1/internal/analysts/ingest      Betrieb: Meldungen anliefern (hoechstens 1.000 je Aufruf)
//   POST /v1/internal/analysts/record      Betrieb: Credits eines Laufs verbuchen
//   POST /v1/internal/analysts/coverage    Betrieb: wie viele der genannten Titel haben 12 Monate mindestens ein Rating
// Betrieb = Authorization: Bearer <VU_ANALYSTS_INGEST_KEY> (Worker-Secret und gleichnamiges GitHub-Secret). Ohne Secret
// antworten die Betriebswege 503 ANALYSTS_INGEST_NOT_CONFIGURED. Der KI-Assistent (workers/vu-ask) liest hier nichts.

import {HttpError, json, readJson} from './http.mjs';
import {requireUser} from './auth.mjs';
import {timingSafeEqual} from './crypto.mjs';

export const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
export const PATH = /^\/v1\/analysts\/([A-Za-z0-9.-]{1,12})$/;
const NO_STORE = {'Cache-Control': 'private, no-store'};

// Einstufung -> Kaufen/Halten/Verkaufen (Benzinga-Woerter, klein geschrieben verglichen).
const BUY = /^(strong buy|buy|conviction buy|outperform|market outperform|sector outperform|overweight|accumulate|add|positive|top pick|long-term buy|speculative buy|moderate buy|outperformer|sector overweight)$/;
const HOLD = /^(hold|neutral|market perform|sector perform|equal-weight|equal weight|in-line|in line|peer perform|perform|sector weight|mixed|fair value|market weight|moderate hold)$/;
const SELL = /^(sell|strong sell|underperform|market underperform|sector underperform|underweight|reduce|negative|moderate sell|underperformer)$/;
export function bucket(rating) {
  const r = String(rating || '').trim().toLowerCase();
  return BUY.test(r) ? 'buy' : HOLD.test(r) ? 'hold' : SELL.test(r) ? 'sell' : null;
}
export function actionDe(action, actionPt) {
  const a = String(action || '').toLowerCase(), p = String(actionPt || '').toLowerCase();
  if (a.startsWith('upgrade')) return 'Hochgestuft';
  if (a.startsWith('downgrade')) return 'Abgestuft';
  if (a.startsWith('initiate')) return 'Neu aufgenommen';
  if (a.startsWith('reinstate')) return 'Wieder aufgenommen';
  if (a.startsWith('assume')) return 'Übernommen';
  if (a.startsWith('suspend') || a.startsWith('terminate')) return 'Eingestellt';
  if (p.startsWith('raise')) return 'Kursziel angehoben';
  if (p.startsWith('lower')) return 'Kursziel gesenkt';
  if (a.startsWith('reiterate')) return 'Bekräftigt';
  return 'Bestätigt';
}
const num = x => { const n = Number(x); return Number.isFinite(n) && n > 0 ? n : null; };
const round2 = x => Math.round(x * 100) / 100;

/** Sicht aus den Einzelmeldungen (neueste zuerst): je Bank die juengste Meldung zaehlt fuer Spanne und Verteilung. */
export function summarize(rows, today = new Date().toISOString().slice(0, 10)) {
  const list = Array.isArray(rows) ? rows : [];
  const latest = new Map();
  for (const r of list) { const k = r.firmId || r.firm; if (k && !latest.has(k)) latest.set(k, r); }
  const active = [...latest.values()].filter(r => !/^(suspend|terminate)/i.test(String(r.action || '')));
  const targets = active.map(r => num(r.pt)).filter(x => x !== null).sort((a, b) => a - b);
  const counts = {buy: 0, hold: 0, sell: 0};
  for (const r of active) { const b = bucket(r.rating); if (b) counts[b]++; }
  const currency = (active.find(r => r.currency) || {}).currency || null;
  const median = targets.length ? (targets.length % 2 ? targets[(targets.length - 1) / 2] : (targets[targets.length / 2 - 1] + targets[targets.length / 2]) / 2) : null;
  return {
    asOf: list[0]?.date || null, today, ratings: list.length, firms: active.length, currency,
    target: targets.length ? {low: targets[0], high: targets.at(-1), mean: round2(targets.reduce((s, x) => s + x, 0) / targets.length), median: round2(median), count: targets.length} : null,
    counts,
    changes: list.slice(0, 12).map(r => ({date: r.date, firm: r.firm || null, action: actionDe(r.action, r.actionPt),
      ratingPrior: bucket(r.ratingPrior), rating: bucket(r.rating), ptPrior: num(r.ptPrior), pt: num(r.pt)})),
    ...history(list, today),
  };
}

const DAY = 864e5;
/** Verlauf ueber 12 Monate fuer die Anzeige (Variante C, Owner 23.12.2026):
 *  points     einzelne Kursziele (Datum, Ziel),
 *  weeks      je Woche Tief/Mittel/Hoch aus der juengsten Meldung je Bank bis zu diesem Tag (ab 3 Banken),
 *  consensus  je Monat Kaufen/Halten/Verkaufen der juengsten Einstufung je Bank am Monatsende. */
export function history(rows, today) {
  const end = Date.parse(today + 'T00:00:00Z'), start = end - 364 * DAY;
  const asc = rows.filter(r => r.date && Date.parse(r.date) >= start).slice().reverse();
  const points = asc.filter(r => num(r.pt)).map(r => ({date: r.date, pt: num(r.pt)}));
  const pt = new Map(), rt = new Map();
  let i = 0;
  const upto = t => {
    for (; i < asc.length && Date.parse(asc[i].date) <= t; i++) {
      const r = asc[i], k = r.firmId || r.firm;
      if (!k) continue;
      if (/^(suspend|terminate)/i.test(String(r.action || ''))) { pt.delete(k); rt.delete(k); continue; }
      if (num(r.pt)) pt.set(k, num(r.pt));
      if (bucket(r.rating)) rt.set(k, bucket(r.rating));
    }
  };
  const weeks = [], ends = [];
  for (let m = 11; m >= 0; m--) { const d = new Date(end); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - m + 1); ends.push(Math.min(end, d.getTime() - DAY)); }
  const consensus = [];
  let e = 0;
  for (let t = start; t <= end; t += 7 * DAY) {
    for (; e < ends.length && ends[e] < t; e++) { upto(ends[e]); consensus.push(tally(ends[e])); }
    upto(t);
    const v = [...pt.values()], date = new Date(t).toISOString().slice(0, 10);
    weeks.push(v.length >= 3 ? {date, low: Math.min(...v), mean: round2(v.reduce((s, x) => s + x, 0) / v.length), high: Math.max(...v)} : {date, low: null, mean: null, high: null});
  }
  for (; e < ends.length; e++) { upto(ends[e]); consensus.push(tally(ends[e])); }
  function tally(t) {
    const c = {month: new Date(t).toISOString().slice(0, 7), buy: 0, hold: 0, sell: 0};
    for (const b of rt.values()) c[b]++;
    return c;
  }
  return {points, weeks, consensus};
}

// GET /v1/analysts/<Ticker>
export async function forTicker(ctx) {
  const m = PATH.exec(new URL(ctx.request.url).pathname);
  const ticker = m ? m[1].toUpperCase() : '';
  if (!TICKER.test(ticker)) throw new HttpError(400, 'TICKER_INVALID');
  const user = await requireUser(ctx);
  await ctx.limit('analysts', user.id);
  const rows = await ctx.sb.user.rpc(user.accessToken, 'analyst_ratings_for', {p_ticker: ticker});
  return json(ctx.request, ctx.cfg, 200, {ticker, source: 'licensed-provider', thirdParty: true, ...summarize(rows)}, {cookies: ctx.outCookies, headers: NO_STORE});
}

function requireOps(ctx) {
  const key = ctx.cfg.analysts?.ingestKey || '';
  if (!key) throw new HttpError(503, 'ANALYSTS_INGEST_NOT_CONFIGURED');
  const auth = ctx.request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !timingSafeEqual(auth.slice(7).trim(), key)) throw new HttpError(401, 'NOT_AUTHORIZED');
}
const ops = (ctx, body) => json(ctx.request, ctx.cfg, 200, body, {headers: NO_STORE});

export async function state(ctx) { requireOps(ctx); return ops(ctx, await ctx.sb.service.rpc('analyst_sync_state')); }

export async function ingest(ctx) {
  requireOps(ctx);
  const body = await readJson(ctx.request, 1_500_000);
  if (!Array.isArray(body.rows) || body.rows.length > 1000) throw new HttpError(400, 'ROWS_INVALID');
  const n = await ctx.sb.service.rpc('analyst_ratings_ingest', {p_rows: body.rows});
  return ops(ctx, {stored: n});
}

export async function record(ctx) {
  requireOps(ctx);
  const b = await readJson(ctx.request);
  if (!['delta', 'fill'].includes(b.kind) || !Number.isInteger(b.credits) || b.credits < 0 || b.credits > 5000) throw new HttpError(400, 'RECORD_INVALID');
  return ops(ctx, await ctx.sb.service.rpc('analyst_sync_record', {p_kind: b.kind, p_credits: b.credits,
    p_rows: Number.isInteger(b.rows) ? b.rows : 0, p_max_updated: Number.isInteger(b.maxUpdated) ? b.maxUpdated : null}));
}

export async function coverage(ctx) {
  requireOps(ctx);
  const b = await readJson(ctx.request, 200_000);
  const tickers = Array.isArray(b.tickers) ? b.tickers.filter(t => typeof t === 'string' && TICKER.test(t)) : [];
  if (!tickers.length || tickers.length > 10000) throw new HttpError(400, 'TICKERS_INVALID');
  return ops(ctx, {requested: tickers.length, covered: await ctx.sb.service.rpc('analyst_coverage', {p_tickers: tickers})});
}
