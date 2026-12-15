/** Einmalige Hongkong-Probe (XHKG), Forschung fuer die Frage "Asien-Ebene?"
 * (Steuerung 15.12.2026). Hoechstens 10 echte Marketstack-Anfragen, keine
 * Wiederholung, kein Cache. Ergebnis nur als Zaehl-Zusammenfassung (Abdeckung,
 * erste/letzte Bar, Luecken gegen den aus 0700 abgeleiteten Handelskalender,
 * Fehlercodes, Kontingent); keine Kurse, nichts wird committet.
 * Aufruf: node scripts/marketstack/hk-probe.mjs --out=<datei.json> [--to=YYYY-MM-DD] */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createMarketstackClient } = require('../../providers/marketstack/client.js');

export const VERSION = 'vu-hk-probe-1';
export const MAX_REQUESTS = 10;
export const MIN_QUOTA_REMAINING = 5000;
export const FROM = '2016-01-01';
// 0700 (Tencent) handelt an jedem HKEX-Tag und dient als Referenzkalender.
export const SYMBOLS = Object.freeze(['0700.XHKG', '1810.XHKG', '9880.XHKG', '3750.XHKG']);
const REFERENCE = '0700.XHKG';

export function weekdaysBetween(from, to) {
  let n = 0;
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) { const d = new Date(t).getUTCDay(); if (d && d < 6) n++; }
  return n;
}

export function summarizeSeries(dates, referenceDates) {
  const ds = [...new Set(dates)].sort();
  if (!ds.length) return { bars: 0, firstBar: null, lastBar: null };
  const first = ds[0], last = ds[ds.length - 1], have = new Set(ds);
  const ref = (referenceDates || []).filter(d => d >= first && d <= last);
  const missing = ref.filter(d => !have.has(d));
  const byYear = {};
  for (const d of ds) byYear[d.slice(0, 4)] = (byYear[d.slice(0, 4)] || 0) + 1;
  return { bars: ds.length, firstBar: first, lastBar: last, barsPerYear: byYear,
    weekdaysInRange: weekdaysBetween(first, last),
    referenceDaysInRange: ref.length, missingVsReference: missing.length,
    missingRatio: ref.length ? Number((missing.length / ref.length).toFixed(4)) : null,
    missingSample: missing.slice(0, 10) };
}

export function lastObservedQuota(manifestPath, month) {
  try {
    const q = JSON.parse(readFileSync(manifestPath, 'utf8'))?.refresh?.quota;
    return q && String(q.observedAt || '').slice(0, 7) === month && Number.isFinite(q.remaining) ? q.remaining : null;
  } catch { return null; }
}

export async function runProbe({ apiKey, fetchImpl, to, manifestPath = 'discover/data/europe/manifest.json', now = Date.now, sleep } = {}) {
  const month = new Date(now()).toISOString().slice(0, 7);
  const result = { version: VERSION, generatedAt: new Date(now()).toISOString(), from: FROM, to, maxRequests: MAX_REQUESTS,
    minQuotaRemaining: MIN_QUOTA_REMAINING, requests: [], quota: { before: lastObservedQuota(manifestPath, month), limit: null, remaining: null },
    exchange: null, search: null, series: {}, terminalReason: null };
  if (result.quota.before !== null && result.quota.before - MAX_REQUESTS < MIN_QUOTA_REMAINING) { result.terminalReason = 'QUOTA_RESERVE_FROM_LAST_RUN'; return result; }
  let used = 0, headers = null;
  const client = createMarketstackClient({ apiKey, fetchImpl, sleep, maxRequests: MAX_REQUESTS, maxCredits: MAX_REQUESTS, maxRetries: 0, cacheTtlMs: 0,
    minIntervalMs: 300, timeoutMs: 45000,
    sharedBudget: { reserve: () => { if (used >= MAX_REQUESTS) { const e = new Error('cap'); e.code = 'PROBE_CAP'; throw e; } used++; } },
    onResponse: r => { headers = r.usageHeaders || {}; } });
  async function call(endpoint, params, purpose) {
    if (result.terminalReason) return null;
    if (used >= MAX_REQUESTS) { result.terminalReason = 'REQUEST_CAP_REACHED'; return null; }
    headers = null;
    const res = await client.request(endpoint, params, { cacheTtlMs: 0 });
    const rem = headers && Number(headers['x-quota-remaining']);
    if (headers && Number.isFinite(Number(headers['x-quota-limit']))) result.quota.limit = Number(headers['x-quota-limit']);
    if (Number.isFinite(rem)) result.quota.remaining = rem;
    const ok = !!(res && res.ok === true);
    const err = ok ? null : (res || { reason: 'noResponse' });
    result.requests.push({ n: used, purpose, endpoint, params: { ...params }, ok, status: err?.status ?? null,
      errorReason: err ? (err.reason || 'error') : null, providerErrorType: err?.providerErrorType || null,
      charged: headers?.['x-increment-usage'] ?? null });
    if (err && ['authError', 'quotaExceeded'].includes(err.reason)) result.terminalReason = 'PROVIDER_' + err.reason;
    if (Number.isFinite(rem) && rem < MIN_QUOTA_REMAINING) result.terminalReason = 'QUOTA_RESERVE_REACHED';
    return ok ? res.data : null;
  }
    const ex = (await call('/exchanges/XHKG', {}, 'exchange'));
  result.exchange = ex ? { name: ex.name ?? ex.data?.name ?? null, mic: ex.mic ?? ex.data?.mic ?? null, country: ex.country ?? ex.data?.country ?? null } : null;
  const se = (await call('/tickerslist', { search: 'Xiaomi', exchange: 'XHKG' }, 'search'));
  const rows = Array.isArray(se?.data) ? se.data : [];
  result.search = { rows: rows.length, tickers: rows.slice(0, 10).map(r => ({ ticker: r.ticker ?? r.symbol ?? null, name: r.name ?? null, mic: r.stock_exchange?.mic ?? r.mic ?? r.exchange ?? null })) };
  const dates = {};
  for (const symbol of SYMBOLS) {
    dates[symbol] = []; let offset = 0, total = null, complete = false, firstError = null;
    for (;;) {
      const d = (await call('/eod', { symbols: symbol, exchange: 'XHKG', date_from: FROM, date_to: to, limit: 1000, offset, sort: 'ASC' }, 'eod ' + symbol));
      if (!d) { firstError = result.requests.at(-1)?.providerErrorType || result.requests.at(-1)?.errorReason || result.terminalReason; break; }
      const page = Array.isArray(d.data) ? d.data : [];
      for (const r of page) if (r && typeof r.date === 'string') dates[symbol].push(r.date.slice(0, 10));
      total = Number(d.pagination?.total ?? page.length);
      offset += page.length;
      if (!page.length || offset >= total) { complete = true; break; }
    }
    result.series[symbol] = { complete, providerTotal: total, error: firstError };
  }
  const ref = [...new Set(dates[REFERENCE])].sort();
  for (const symbol of SYMBOLS) Object.assign(result.series[symbol], summarizeSeries(dates[symbol], symbol === REFERENCE ? null : ref));
  if (ref.length) result.series[REFERENCE].referenceNote = 'Referenz; weekdaysInRange - bars = Feiertage/Schliessungen (erwartet ~10-13 je Jahr)';
  result.requestsUsed = used;
  return result;
}

export function markdown(r) {
  const L = [`## Hongkong-Probe (XHKG) ${r.generatedAt.slice(0, 10)}`, '', `Anfragen: ${r.requestsUsed ?? r.requests.length}/${r.maxRequests} · Kontingent: ${r.quota.remaining ?? '?'} von ${r.quota.limit ?? '?'} übrig · Abbruch: ${r.terminalReason || 'keiner'}`, '',
    `Börse: ${JSON.stringify(r.exchange)} · Suche Xiaomi: ${r.search ? r.search.rows + ' Treffer ' + JSON.stringify(r.search.tickers) : 'keine'}`, '',
    '| Symbol | Bars | erste | letzte | Referenztage | fehlend | Quote | vollständig | Fehler |', '|---|---|---|---|---|---|---|---|---|'];
  for (const [s, x] of Object.entries(r.series)) L.push(`| ${s} | ${x.bars} | ${x.firstBar ?? '-'} | ${x.lastBar ?? '-'} | ${x.referenceDaysInRange ?? (x.weekdaysInRange != null ? 'Wt ' + x.weekdaysInRange : '-')} | ${x.missingVsReference ?? '-'} | ${x.missingRatio ?? '-'} | ${x.complete} | ${x.error ?? ''} |`);
  L.push('', '| # | Zweck | ok | Status | Fehler | belastet |', '|---|---|---|---|---|---|');
  for (const q of r.requests) L.push(`| ${q.n} | ${q.purpose} | ${q.ok} | ${q.status ?? ''} | ${q.providerErrorType || q.errorReason || ''} | ${q.charged ?? ''} |`);
  return L.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = k => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const out = arg('out');
  if (!out) { console.error('--out=<datei.json> fehlt'); process.exit(2); }
  const apiKey = process.env.MARKETSTACK_API_KEY;
  if (!apiKey) { console.error('MARKETSTACK_API_KEY fehlt'); process.exit(2); }
  const to = arg('to') || new Date().toISOString().slice(0, 10);
  const r = await runProbe({ apiKey, to });
  if (JSON.stringify(r).includes(apiKey)) { console.error('Schlüssel im Ergebnis'); process.exit(1); }
  writeFileSync(out, JSON.stringify(r, null, 1) + '\n');
  const md = markdown(r);
  process.stdout.write(md);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md, { flag: 'a' });
}
