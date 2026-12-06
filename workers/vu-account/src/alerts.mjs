// Alarme zustellbar (Owner 29.11.2026): zweiter Zustellweg E-MAIL fuer die Watchlist-Ereignisse und frei waehlbare
// Kursschwellen je Watchlist-Titel. Eingebaut, AUS bis zur E-Mail-Abnahme (VU_WATCHLIST_ALERTS_ENABLED,
// docs/accounts/BREVO.md Abschnitt C, docs/accounts/WATCHLIST.md §7a). Aus: jede Route antwortet 404 ohne Sitzungs- oder
// Datenbankabfrage, der Cron liest und verschickt nichts.
//
//   E-Mail      Je Alarm-Art waehlt das Konto den Zustellweg E-Mail (alert_email_settings, eigener Wunsch mit Textfassung
//               und Zeitpunkt; getrennt vom Newsletter). Versand als EINE Sammelmail je Konto und UTC-Tag mit allen
//               Ereignissen der eigenen Watchlist; Reservierung vor dem Versand (alert_email_log), nur bestaetigte
//               Adressen, Abmeldelink mit HMAC-Signatur in jeder Mail. App-Push (push.mjs) bleibt unveraendert.
//   Schwellen   „Kurs ueber X“ / „Kurs unter X“ zum veroeffentlichten Tagesschluss. Der Schluss kommt aus der
//               ausgelieferten Watchlist-Uebersicht (core/data/watchlist-summary-v1, Feld c/cd/pu: der veroeffentlichte
//               Schluss nach quant/engines/published-close.js, ADR-002) - keine eigene Preisableitung, keine Umrechnung,
//               auch nicht bei einem Split. Eine Schwelle loest einmal aus und ruht, bis das Konto sie wieder aktiviert.
// Keine Adressen, Konto-Kennungen oder Mailinhalte in Protokollen: Ergebnisse sind nur Zaehler.

import Identity from '../../../core/identity.js';
import {HttpError, json, readJson} from './http.mjs';
import {requireUser} from './auth.mjs';
import {SupabaseError} from './supabase.mjs';
import {hmacSha256Hex, timingSafeEqual} from './crypto.mjs';
import {deliverableEvents} from './push.mjs';
import {alertDigest} from './mail.mjs';
import {instrumentId} from './watchlist.mjs';

export const SUMMARY_BASE = 'https://research.visionuniverse.de/core/data/watchlist-summary-v1';
export const EVENTS_URL = 'https://research.visionuniverse.de/core/data/watchlist-events-v1.json';
export const SUMMARY_SCHEMA = /^vu-watchlist-summary-1\./;
// Zustellbare Arten per E-Mail: dieselben Watchlist-Ereignisse wie der App-Push (push.mjs#deliverableEvents) und die Kursschwellen.
export const EMAIL_TYPES = Object.freeze(['PRICE_MOVE', 'PRICE_EVENT', 'EARNINGS', 'SUPERTRADER_SIGNAL', 'QUANT_CHANGE', 'FUND_13F',
  'ELLIOTT_CHANGE', 'PRICE_THRESHOLD']);
// Wortlaut des ausdruecklichen Wunsches; die Fassung steht je Konto in alert_email_settings.consent_version.
export const CONSENT = Object.freeze({
  version: 'vu-alarm-mail-v1',
  text: 'Ich möchte die eingeschalteten Alarme zu Titeln meiner Watchlist per E-Mail an die Adresse meines Kontos erhalten, höchstens eine Sammelmail am Tag. Das ist kein Newsletter. Ich kann den Zustellweg jederzeit hier oder über den Abmeldelink in jeder E-Mail ausschalten.',
});
export const THRESHOLD_MAX = 1000000;
// Je Cron-Lauf (Cloudflare Workers Free: 50 Unteranfragen je Aufruf, der Cron teilt sie mit Postausgang, Brevo und Push).
const MAX_SHARDS_PER_RUN = 8, MAX_MAILS_PER_RUN = 10, EVENT_WINDOW_MS = 48 * 3600 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TICKER = /^[A-Z0-9.\-]{1,24}$/;

export const enabled = cfg => cfg?.alerts?.enabled === true;
function assertEnabled(ctx) { if (!enabled(ctx.cfg)) throw new HttpError(404, 'ALERTS_NOT_ACTIVATED'); }
// Zustellweg E-Mail: eigener Schalter (VU_ALERT_EMAIL_ENABLED). Aus (Owner 06.12.2026): nur Kursschwellen, keine Mail.
export const emailEnabled = cfg => enabled(cfg) && cfg?.alerts?.emailEnabled === true;
function assertEmailEnabled(ctx) { if (!emailEnabled(ctx.cfg)) throw new HttpError(404, 'ALERT_EMAIL_NOT_ACTIVATED'); }
// Mail geht nur mit eingeschaltetem Zustellweg, Absender, Brevo-Schluessel und Signaturschluessel fuer den Abmeldelink.
export const mailReady = (cfg, mailer) => Boolean(emailEnabled(cfg) && mailer?.configured && cfg?.alerts?.linkSecret);

// ------------------------------------------------------------------ Eingaben
export function emailTypes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'ALERT_TYPES_INVALID');
  const out = {};
  for (const [k, b] of Object.entries(value)) {
    if (!EMAIL_TYPES.includes(k) || typeof b !== 'boolean') throw new HttpError(400, 'ALERT_TYPES_INVALID');
    out[k] = b;
  }
  return out;
}
// Zahl > 0, hoechstens THRESHOLD_MAX, hoechstens vier Nachkommastellen. Kein Text, kein NaN, kein Infinity.
export function thresholdValue(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > THRESHOLD_MAX) throw new HttpError(400, 'THRESHOLD_INVALID');
  const rounded = Math.round(value * 10000) / 10000;
  if (Math.abs(rounded - value) > 1e-9 || rounded <= 0) throw new HttpError(400, 'THRESHOLD_INVALID');
  return rounded;
}
export function direction(value) {
  if (value !== 'above' && value !== 'below') throw new HttpError(400, 'THRESHOLD_DIRECTION_INVALID');
  return value;
}
function uuid(value, state) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, state);
  return value;
}

// ------------------------------------------------------------------ Veroeffentlichter Schluss aus der Uebersicht
// Zeile eines Instruments in einer Scherbe der Watchlist-Uebersicht -> {ticker, close, date, currency} | null.
// Nur ein aktives Listing mit veroeffentlichtem Schluss (c > 0), Stichtag (cd) und Waehrung (pu) gehoert zum
// Produktumfang; delistete, gesperrte (Ticker-Quarantaene) und kurslose Titel haben keinen Schluss.
export function closeFor(shard, id) {
  const c = shard && SUMMARY_SCHEMA.test(String(shard.schemaVersion || '')) ? shard.cols : null;
  if (!c || !Array.isArray(c.i)) return null;
  const k = c.i.indexOf(id);
  if (k < 0 || c.act?.[k] !== 1) return null;
  const close = c.c?.[k], date = c.cd?.[k], currency = c.pu?.[k], ticker = c.s?.[k];
  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) return null;
  if (!DAY.test(String(date || '')) || !/^[A-Z]{3}$/.test(String(currency || '')) || !TICKER.test(String(ticker || ''))) return null;
  return {ticker, close, date, currency};
}
// Entscheidung fuer eine Schwelle: ausgeloest nur durch einen Schluss NACH dem zuletzt geprueften Stichtag, in der
// Waehrung der Schwelle, streng ueber bzw. unter dem Wert. Der Schluss wird genommen, wie er veroeffentlicht ist.
export function decide(threshold, close) {
  const fired = Boolean(close) && close.currency === threshold.currency
    && (!threshold.checkedDate || close.date > threshold.checkedDate)
    && (threshold.direction === 'above' ? close.close > Number(threshold.threshold) : threshold.direction === 'below' ? close.close < Number(threshold.threshold) : false);
  return {id: threshold.id, fired, close: close ? close.close : null, date: close ? close.date : null};
}
async function fetchJson(fetchImpl, url) {
  const res = await fetchImpl(url);
  if (!res.ok) return null;
  try { return await res.json(); } catch { return null; }
}
const shardUrl = ticker => `${SUMMARY_BASE}/rows/${Identity.shardKey(ticker)}.json`;

// ------------------------------------------------------------------ Routen (Konto)
const DB_STATES = [
  [/THRESHOLD_LIMIT_REACHED/, 409], [/THRESHOLD_NOT_ON_WATCHLIST/, 409], [/THRESHOLD_NOT_FOUND/, 404], [/THRESHOLD_NOT_OWNED/, 404],
  [/THRESHOLD_INVALID/, 400], [/FEATURE_NOT_IN_PLAN/, 403], [/ALERT_CONSENT_REQUIRED/, 400], [/ALERT_TYPES_INVALID/, 400],
  [/ALERT_SETTINGS_NOT_OWNED/, 404],
];
async function db(fn) {
  try { return await fn(); } catch (e) {
    if (e instanceof SupabaseError) {
      const msg = String(e.upstreamMessage || e.code || '');
      for (const [re, status] of DB_STATES) if (re.test(msg)) throw new HttpError(status, msg.match(re)[0]);
    }
    throw e;
  }
}
const one = rows => (Array.isArray(rows) ? rows[0] || null : null);
const thresholdOut = t => ({id: t.id, instrumentId: t.instrument_id ?? t.instrumentId, ticker: t.ticker, direction: t.direction,
  threshold: Number(t.threshold), currency: t.currency, active: t.active === true,
  triggeredAt: (t.triggered_at ?? t.triggeredAt) || null, triggeredDate: (t.triggered_date ?? t.triggeredDate) || null,
  triggeredClose: (t.triggered_close ?? t.triggeredClose) == null ? null : Number(t.triggered_close ?? t.triggeredClose),
  createdAt: (t.created_at ?? t.createdAt) || null});
const emailOut = (ctx, user, s) => ({enabled: emailEnabled(ctx.cfg), available: mailReady(ctx.cfg, ctx.mailer), address: user.email || null,
  types: (s && (s.types || {})) || {}, consentedAt: (s && (s.consented_at ?? s.consentedAt)) || null,
  unsubscribedAt: (s && (s.unsubscribed_at ?? s.unsubscribedAt)) || null,
  consent: CONSENT, maxPerDay: 1, hourUtc: ctx.cfg.alerts.mailHourUtc});

export async function overview(ctx) {
  assertEnabled(ctx);
  const user = await requireUser(ctx);
  const t = user.accessToken, f = {user_id: `eq.${user.id}`};
  const [settings, thresholds, limits, ent] = await Promise.all([
    ctx.sb.user.select(t, 'alert_email_settings', f).then(one),
    ctx.sb.user.select(t, 'price_thresholds', {...f, order: 'created_at.desc', limit: '500'}),
    ctx.sb.user.select(t, 'alert_plan_limits', {}),
    ctx.sb.user.rpc(t, 'my_entitlements'),
  ]);
  const plan = (ent && ent.plan_id) || 'free';
  const limit = (limits || []).find(l => l.plan_id === plan);
  return json(ctx.request, ctx.cfg, 200, {
    email: emailOut(ctx, user, settings),
    thresholds: (thresholds || []).map(thresholdOut),
    limits: {plan, thresholds: limit ? limit.price_thresholds : 0, max: THRESHOLD_MAX},
  }, {cookies: ctx.outCookies, headers: {'Cache-Control': 'private, no-store'}});
}

// {types: {ART: bool}, consent: 'vu-alarm-mail-v1'}: Einschalten einer Art braucht die ausdrueckliche Bestaetigung des
// Wortlauts (CONSENT.text) in derselben Anfrage; Ausschalten geht immer.
export async function setEmail(ctx) {
  assertEnabled(ctx);
  assertEmailEnabled(ctx);
  const user = await requireUser(ctx);
  await ctx.limit('alerts', user.id);
  const body = await readJson(ctx.request);
  const types = emailTypes(body.types);
  if (Object.values(types).some(Boolean) && body.consent !== CONSENT.version) throw new HttpError(400, 'ALERT_CONSENT_REQUIRED');
  const r = await db(() => ctx.sb.user.rpc(user.accessToken, 'alert_email_set', {p_types: types, p_version: CONSENT.version}));
  return json(ctx.request, ctx.cfg, 200, {state: 'SAVED', email: emailOut(ctx, user, r)}, {cookies: ctx.outCookies});
}

// {instrumentId, ticker, direction: 'above'|'below', value}. Der Titel muss im Produktumfang stehen (aktives Listing mit
// veroeffentlichtem Schluss in der Uebersicht) und auf der eigenen Watchlist (prueft die Datenbank, wie die Tarifgrenze).
export async function addThreshold(ctx) {
  assertEnabled(ctx);
  const user = await requireUser(ctx);
  await ctx.limit('alerts', user.id);
  const body = await readJson(ctx.request);
  const id = instrumentId(body.instrumentId), dir = direction(body.direction), value = thresholdValue(body.value);
  const ticker = String(body.ticker || '').trim().toUpperCase();
  if (!TICKER.test(ticker)) throw new HttpError(400, 'TICKER_INVALID');
  const close = closeFor(await fetchJson(ctx.fetchImpl, shardUrl(ticker)), id);
  if (!close) throw new HttpError(409, 'THRESHOLD_INSTRUMENT_UNAVAILABLE');
  const r = await db(() => ctx.sb.user.rpc(user.accessToken, 'price_threshold_add', {p_instrument: id, p_ticker: close.ticker,
    p_direction: dir, p_threshold: value, p_currency: close.currency, p_close_date: close.date}));
  return json(ctx.request, ctx.cfg, r.state === 'ADDED' ? 201 : 200, {state: r.state, threshold: thresholdOut(r.threshold),
    lastClose: {close: close.close, date: close.date, currency: close.currency}}, {cookies: ctx.outCookies});
}
export async function removeThreshold(ctx) {
  assertEnabled(ctx);
  const user = await requireUser(ctx);
  await ctx.limit('alerts', user.id);
  const body = await readJson(ctx.request);
  const removed = await db(() => ctx.sb.user.rpc(user.accessToken, 'price_threshold_remove', {p_id: uuid(body.id, 'THRESHOLD_ID_INVALID')}));
  return json(ctx.request, ctx.cfg, 200, {state: removed ? 'REMOVED' : 'NOT_PRESENT'}, {cookies: ctx.outCookies});
}
export async function reactivateThreshold(ctx) {
  assertEnabled(ctx);
  const user = await requireUser(ctx);
  await ctx.limit('alerts', user.id);
  const body = await readJson(ctx.request);
  const r = await db(() => ctx.sb.user.rpc(user.accessToken, 'price_threshold_reactivate', {p_id: uuid(body.id, 'THRESHOLD_ID_INVALID')}));
  return json(ctx.request, ctx.cfg, 200, {state: 'REACTIVATED', threshold: thresholdOut(r)}, {cookies: ctx.outCookies});
}

// ------------------------------------------------------------------ Abmeldelink
// Nicht erratbar: HMAC-SHA-256 ueber die Konto-Kennung mit dem Worker-Secret. Kein Ablauf (ein Abmeldelink muss auch
// in einer alten Mail gelten); er kann nur abmelden, nichts lesen und nichts einschalten.
export const unsubscribeToken = (secret, userId) => hmacSha256Hex(secret, `vu-alert-unsubscribe-v1:${userId}`);
export async function unsubscribeUrl(cfg, userId) {
  return `${cfg.apiOrigin}/alarme/abmelden?u=${userId}&t=${await unsubscribeToken(cfg.alerts.linkSecret, userId)}`;
}
// -> Konto-Kennung, wenn Kennung und Signatur stimmen, sonst null.
export async function verifyUnsubscribe(cfg, userId, token) {
  if (!emailEnabled(cfg) || !cfg?.alerts?.linkSecret || typeof userId !== 'string' || !UUID.test(userId) || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  return timingSafeEqual(await unsubscribeToken(cfg.alerts.linkSecret, userId), token) ? userId : null;
}

// ------------------------------------------------------------------ Cron: Schwellen pruefen
// Liest den Kursstand der Uebersicht, holt die noch nicht geprueften aktiven Schwellen, laedt hoechstens
// MAX_SHARDS_PER_RUN Scherben und haelt die Entscheidungen fest. Der Rest folgt im naechsten Lauf (alle 10 Minuten).
export async function runThresholds({service, fetchImpl, now = Date.now}) {
  const meta = await fetchJson(fetchImpl, `${SUMMARY_BASE}/meta.json`);
  const asOf = meta && SUMMARY_SCHEMA.test(String(meta.schemaVersion || '')) ? meta.sources?.price?.asOf : null;
  const today = new Date(now()).toISOString().slice(0, 10);
  if (!DAY.test(String(asOf || '')) || asOf > today) return {skipped: 'PRICE_AS_OF_UNAVAILABLE'};
  const pending = await service.rpc('alert_thresholds_pending', {p_as_of: asOf, p_limit: 300});
  if (!Array.isArray(pending) || !pending.length) return {checked: 0, fired: 0};
  const byShard = new Map();
  for (const t of pending) {
    if (!TICKER.test(String(t.ticker || ''))) continue;
    const key = Identity.shardKey(t.ticker);
    if (!byShard.has(key) && byShard.size >= MAX_SHARDS_PER_RUN) continue;
    byShard.set(key, [...(byShard.get(key) || []), t]);
  }
  const decisions = [];
  for (const [key, list] of byShard) {
    const shard = await fetchJson(fetchImpl, `${SUMMARY_BASE}/rows/${key}.json`);
    if (!shard) continue; // Scherbe gerade nicht lesbar: unveraendert offen, naechster Lauf
    for (const t of list) {
      const close = closeFor(shard, t.instrumentId);
      // Ein Schluss nach dem Kursstand der Uebersicht waere widerspruechlich: nicht werten.
      decisions.push(decide(t, close && close.date <= asOf ? close : null));
    }
  }
  if (!decisions.length) return {checked: 0, fired: 0};
  const r = await service.rpc('alert_thresholds_apply', {p_decisions: decisions, p_as_of: asOf});
  return {checked: Number(r?.checked) || 0, fired: Number(r?.fired) || 0};
}

// ------------------------------------------------------------------ Cron: Sammelmail
// Ereignisse fuer die Mail: dieselbe Pruefung wie der App-Push, aber 48 Stunden (die Sammelmail kommt einmal am Tag;
// die Datenbank liefert jedes Ereignis je Konto nur einmal) und nur mit Kuerzel (Link zur Aktie).
export function mailEvents(doc, now) {
  return deliverableEvents(doc, now, EVENT_WINDOW_MS).filter(e => TICKER.test(String(e.ticker || '')) && DAY.test(String(e.asOf || '')));
}
export async function runAlertMails({cfg, service, mailer, fetchImpl, now = Date.now}) {
  if (!mailReady(cfg, mailer)) return {skipped: 'ALERT_MAIL_NOT_CONFIGURED'};
  const at = new Date(now());
  if (at.getUTCHours() < cfg.alerts.mailHourUtc) return {skipped: 'BEFORE_MAIL_HOUR'};
  // Fester vertrauenswuerdiger Ort, keine Client-Ereignisse. Ohne Ereignisdatei bleiben die Kursschwellen zustellbar.
  const doc = await fetchJson(fetchImpl, EVENTS_URL);
  const events = doc ? mailEvents(doc, now()) : [];
  const claims = await service.rpc('alert_email_claim_daily', {
    p_events: events.map(e => ({eventId: e.eventId, instrumentId: e.instrumentId, type: e.type, occurredAt: e.occurredAt})),
    p_limit: MAX_MAILS_PER_RUN, p_daily_cap: cfg.alerts.dailyCap});
  if (!Array.isArray(claims) || !claims.length) return {sent: 0, failed: 0};
  const byId = new Map(events.map(e => [e.eventId, e]));
  const results = [];
  let sent = 0, failed = 0;
  for (const claim of claims) {
    let ok = false;
    try {
      const url = await unsubscribeUrl(cfg, claim.userId);
      const mail = alertDigest({events: (claim.eventIds || []).map(id => byId.get(id)).filter(Boolean), thresholds: claim.thresholds || [],
        day: claim.day || at.toISOString().slice(0, 10), unsubscribeUrl: url});
      if (mail && claim.email) {
        ok = await mailer.send({to: claim.email, subject: mail.subject, text: mail.text, html: mail.html, tag: 'vu-watchlist-alerts',
          headers: {'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}}) === 'sent';
      }
    } catch { ok = false; }
    if (ok) sent++; else failed++;
    results.push({userId: claim.userId, day: claim.day, ok});
  }
  await service.rpc('alert_email_result', {p_results: results});
  return {sent, failed};
}

// Ein Aufruf je Cron-Lauf. Schalter aus: kein Netz, keine Datenbank.
export async function runAlerts({cfg, service, mailer, fetchImpl, now = Date.now, log = () => {}}) {
  if (!enabled(cfg)) return {skipped: 'ALERTS_NOT_ACTIVATED'};
  let thresholds, mails;
  try { thresholds = await runThresholds({service, fetchImpl, now}); }
  catch { thresholds = {failed: true}; log('error', 'ALERT_THRESHOLDS_FAILED', {}); }
  try { mails = await runAlertMails({cfg, service, mailer, fetchImpl, now}); }
  catch { mails = {failed: true}; log('error', 'ALERT_MAILS_FAILED', {}); }
  return {thresholds, mails};
}
