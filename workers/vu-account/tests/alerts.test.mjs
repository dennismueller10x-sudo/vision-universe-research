// Alarme zustellbar (Owner 29.11.2026): E-Mail-Sammelmail fuer Watchlist-Ereignisse und frei waehlbare Kursschwellen.
// Eingebaut, AUS bis zur E-Mail-Abnahme (docs/accounts/BREVO.md Abschnitt C). Drei Teile schalten gemeinsam: Worker
// (VU_WATCHLIST_ALERTS_ENABLED), Frontend (ALARME_KONTO in konto/alarme.js) und die Migration (vorbereitet in
// supabase/prepared/). Supabase, Brevo und die Auslieferung sind hier Attrappen; es geht keine Anfrage nach aussen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {webcrypto} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {base64UrlEncode} from '../src/crypto.mjs';
import {createApp} from '../src/index.mjs';
import {loadConfig} from '../src/config.mjs';
import {createMailer, alertDigest, alertEventText, ALERT_LEGAL_NOTICE, ALERT_MAIL_LINES} from '../src/mail.mjs';
import * as alerts from '../src/alerts.mjs';

const require = createRequire(import.meta.url);
const Identity = require('../../../core/identity.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SUPA = 'https://proj.supabase.co';
const API = 'https://konto.example.test';
const USER = '0d3a3c3e-4444-4222-8333-444455556666';
// Die Migration liegt vorbereitet (AUS) oder ausgerollt in supabase/migrations/ (AN, Owner 06.12.2026: Kursschwellen).
const ALERT_SQL = (() => {
  const prepared = 'supabase/prepared/watchlist_alerts.sql';
  if (fs.existsSync(path.join(ROOT, prepared))) return prepared;
  const f = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).find(n => /_watchlist_alerts\.sql$/.test(n));
  return f ? 'supabase/migrations/' + f : prepared;
})();
const SECRET = 'test-link-secret-0123456789abcdef-0123456789';
const ENV = {SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: 'sb_secret_test',
  VU_ACCOUNT_API_ORIGIN: API, VU_SITE_ORIGIN: 'https://research.visionuniverse.de'};
const ON = {...ENV, VU_WATCHLIST_ALERTS_ENABLED: 'true', VU_ALERT_EMAIL_ENABLED: 'true', VU_ALERT_LINK_SECRET: SECRET, BREVO_API_KEY: 'brevo-test', VU_MAIL_SENDER: 'konto@example.test'};
const NOW = Date.parse('2026-11-27T08:00:00Z');
const ROUTES = [['GET', '/v1/alerts'], ['PATCH', '/v1/alerts/email', {types: {PRICE_MOVE: true}, consent: 'vu-alarm-mail-v1'}],
  ['POST', '/v1/alerts/thresholds', {instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', value: 200}],
  ['POST', '/v1/alerts/thresholds/remove', {id: USER}], ['POST', '/v1/alerts/thresholds/reactivate', {id: USER}]];

const keys = await webcrypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const JWK = {...(await webcrypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1', alg: 'ES256'};
async function token(sub) {
  const enc = o => base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)));
  const h = enc({alg: 'ES256', kid: 'k1', typ: 'JWT'});
  const p = enc({iss: SUPA + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub, email: 'nutzer@example.test', exp: Math.floor(Date.now() / 1000) + 600});
  const s = await webcrypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${base64UrlEncode(s)}`;
}
const res = body => new Response(JSON.stringify(body), {headers: {'Content-Type': 'application/json'}});

// Scherbe der Watchlist-Uebersicht (scripts/watchlist/build-summary.mjs#splitSummary): spaltenweise, c = veroeffentlichter Schluss.
const shard = rows => ({schemaVersion: 'vu-watchlist-summary-1.0.0', shard: 'NV', cols: {i: rows.map(r => r.i), s: rows.map(r => r.s),
  act: rows.map(r => r.act ?? 1), c: rows.map(r => r.c ?? null), cd: rows.map(r => r.cd ?? null), pu: rows.map(r => r.pu ?? null)}});
const NVDA = {i: 'vu_abcdef', s: 'NVDA', c: 201.3, cd: '2026-11-26', pu: 'USD'};

// Konto-Worker mit simuliertem Supabase (JWKS, Tabellen, Funktionen) und simulierter Auslieferung.
function app(env, {shards = {NV: shard([NVDA])}} = {}) {
  const calls = [], rpcs = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.origin === SUPA ? u.pathname : url);
    if (u.pathname === '/auth/v1/.well-known/jwks.json') return res({keys: [JWK]});
    if (u.pathname.startsWith('/core/data/watchlist-summary-v1/rows/')) {
      const key = u.pathname.split('/').pop().replace('.json', '');
      return shards[key] ? res(shards[key]) : new Response('', {status: 404});
    }
    if (u.pathname === '/rest/v1/alert_email_settings' || u.pathname === '/rest/v1/price_thresholds') return res([]);
    if (u.pathname === '/rest/v1/alert_plan_limits') return res([{plan_id: 'free', price_thresholds: 100}]);
    const body = init.body ? JSON.parse(init.body) : {};
    if (u.pathname.startsWith('/rest/v1/rpc/')) rpcs.push([u.pathname.slice(13), body]);
    if (u.pathname === '/rest/v1/rpc/my_entitlements') return res({plan_id: 'free', features: {}});
    if (u.pathname === '/rest/v1/rpc/alert_email_set') return res({types: body.p_types, consentVersion: body.p_version, consentedAt: '2026-11-27T08:00:00Z', unsubscribedAt: null});
    if (u.pathname === '/rest/v1/rpc/price_threshold_add') return res({state: 'ADDED', threshold: {id: USER, instrumentId: body.p_instrument, ticker: body.p_ticker,
      direction: body.p_direction, threshold: body.p_threshold, currency: body.p_currency, active: true, checkedDate: body.p_close_date}});
    if (u.pathname === '/rest/v1/rpc/alert_email_unsubscribe') return res(true);
    // Uebrige Betriebsfunktionen des Crons (Postausgang, Fristen, Brevo): leer.
    if (u.pathname === '/rest/v1/rpc/billing_cancellation_health') return res({open: 0, overdue: 0, mails_unsent_30min: 0, mails_dead: 0});
    if (u.pathname.startsWith('/rest/v1/rpc/')) return res([]);
    return new Response('{"message":"unexpected"}', {status: 500});
  };
  return {...createApp({env, fetchImpl, log: () => {}, now: () => NOW}), calls, rpcs};
}
async function call(a, method, p, body) {
  const headers = {Authorization: 'Bearer ' + await token(USER)};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await a.handle(new Request(API + p, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  return {status: r.status, body: await r.json()};
}

// ------------------------------------------------------------------------------------------------ Schalter
test('ALARME-1 AUS (Standard): jede Route 404 ALERTS_NOT_ACTIVATED, Abmeldeseite 404, ohne Sitzungs- oder Datenbankabfrage', async () => {
  for (const flag of [undefined, '', 'false', '1', 'yes', 'on', 'wahr']) {
    const a = app(flag === undefined ? ENV : {...ENV, VU_WATCHLIST_ALERTS_ENABLED: flag, VU_ALERT_LINK_SECRET: SECRET});
    assert.equal(a.cfg.alerts.enabled, false, String(flag));
    for (const [m, p, body] of ROUTES) {
      const r = await call(a, m, p, body);
      assert.deepEqual([r.status, r.body], [404, {state: 'ALERTS_NOT_ACTIVATED'}], `${flag} ${m} ${p}`);
    }
    const link = `/alarme/abmelden?u=${USER}&t=${await alerts.unsubscribeToken(SECRET, USER)}`;
    for (const method of ['GET', 'POST']) assert.equal((await a.handle(new Request(API + link, {method}))).status, 404, method + ' Abmeldelink');
    assert.deepEqual(a.calls, [], 'weder JWKS noch Tabelle noch Funktion noch Auslieferung');
  }
  // Auch ohne eingerichtete Konten 404 statt 503: der Schalter entscheidet zuerst.
  const bare = createApp({env: {}, fetchImpl: async () => { throw new Error('kein Netz'); }, log: () => {}});
  assert.equal((await bare.handle(new Request(API + '/v1/alerts'))).status, 404);
});

test('ALARME-2 AUS: der Cron ruft nichts von den Alarmen auf und meldet kein Feld; runAlerts ohne Netz und Datenbank', async () => {
  const a = app(ENV);
  const result = await a.scheduled();
  assert.equal('alerts' in result, false, 'kein Feld im Cron-Ergebnis');
  assert.equal(a.calls.some(c => /watchlist-summary|alert_|price_threshold/.test(c)), false, 'keine Uebersicht, keine Alarm-Funktion');
  assert.equal(a.rpcs.some(([fn]) => /^alert_|^price_threshold/.test(fn)), false);
  const none = () => { throw new Error('darf nicht aufgerufen werden'); };
  for (const cfg of [loadConfig(ENV), loadConfig({...ENV, VU_WATCHLIST_ALERTS_ENABLED: 'TRUE '}), {}]) {
    if (cfg.alerts?.enabled) continue;
    assert.deepEqual(await alerts.runAlerts({cfg, service: {rpc: none}, mailer: {configured: true, send: none}, fetchImpl: none}), {skipped: 'ALERTS_NOT_ACTIVATED'});
  }
  const index = read('workers/vu-account/src/index.mjs'), account = read('workers/vu-account/src/account.mjs');
  assert.match(index, /if \(alerts\.enabled\(cfg\)\) \{\s*try \{ alertsResult = await alerts\.runAlerts\(/);
  assert.match(account, /alertsOn \? ctx\.sb\.user\.select\(t, 'alert_email_settings', f\) : null/);
});

test('ALARME-16 Zustellweg E-Mail AUS (ausgeliefert, Owner 06.12.2026): Kursschwellen laufen, keine Mail, kein Abmeldelink - auch mit Secret', async () => {
  // Der Mailschalter gilt nur zusammen mit dem Hauptschalter und nur bei genau "true".
  for (const [main, mail, want] of [['true', undefined, false], ['true', 'false', false], ['true', '1', false], ['true', 'ja', false], ['false', 'true', false], ['true', 'true', true]]) {
    const cfg = loadConfig({...ENV, VU_WATCHLIST_ALERTS_ENABLED: main, ...(mail === undefined ? {} : {VU_ALERT_EMAIL_ENABLED: mail}), VU_ALERT_LINK_SECRET: SECRET});
    assert.equal(alerts.emailEnabled(cfg), want, `${main}/${mail}`);
    assert.equal(alerts.mailReady(cfg, {configured: true}), want, 'ohne Zustellweg ist die Mail nie bereit, auch mit Secret und Absender');
  }
  const off = {...ON, VU_ALERT_EMAIL_ENABLED: 'false'};
  const a = app(off);
  assert.equal(a.cfg.alerts.enabled, true); assert.equal(a.cfg.alerts.emailEnabled, false);
  // Uebersicht und Kursschwellen antworten; die Uebersicht sagt, dass es den Zustellweg nicht gibt.
  const o = await call(a, 'GET', '/v1/alerts');
  assert.equal(o.status, 200); assert.equal(o.body.email.enabled, false); assert.equal(o.body.email.available, false);
  const t = await call(a, 'POST', '/v1/alerts/thresholds', {instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', value: 250});
  assert.ok([200, 201].includes(t.status), 'Kursschwelle anlegen: ' + t.status);
  // Zustellweg E-Mail: nicht waehlbar, kein Abmeldelink.
  const e = await call(a, 'PATCH', '/v1/alerts/email', {types: {PRICE_MOVE: true}, consent: 'vu-alarm-mail-v1'});
  assert.deepEqual([e.status, e.body], [404, {state: 'ALERT_EMAIL_NOT_ACTIVATED'}]);
  assert.equal(a.rpcs.some(([fn]) => fn === 'alert_email_set'), false, 'kein Wunsch gespeichert');
  const link = `/alarme/abmelden?u=${USER}&t=${await alerts.unsubscribeToken(SECRET, USER)}`;
  for (const method of ['GET', 'POST']) assert.equal((await a.handle(new Request(API + link, {method}))).status, 404, method + ' Abmeldelink');
  assert.equal(await alerts.verifyUnsubscribe(a.cfg, USER, await alerts.unsubscribeToken(SECRET, USER)), null);
  // Cron: Schwellen werden geprueft, die Sammelmail nicht einmal gelesen.
  const none = () => { throw new Error('darf nicht aufgerufen werden'); };
  const mails = await alerts.runAlertMails({cfg: a.cfg, service: {rpc: none}, mailer: {configured: true, send: none}, fetchImpl: none, now: () => NOW});
  assert.deepEqual(mails, {skipped: 'ALERT_MAIL_NOT_CONFIGURED'});
  // Ausgeliefert: Hauptschalter AN, Zustellweg E-Mail AUS, in Entwicklung und Produktion.
  const toml = read('workers/vu-account/wrangler.toml');
  assert.deepEqual([...toml.matchAll(/^VU_ALERT_EMAIL_ENABLED = "(true|false)"$/gm)].map(m => m[1]), ['false', 'false']);
});

test('ALARME-3 Schalterkette: Worker, Frontend und Migration stehen gemeinsam (ausgeliefert: Kursschwellen AN)', () => {
  const toml = read('workers/vu-account/wrangler.toml');
  const values = [...toml.matchAll(/^VU_WATCHLIST_ALERTS_ENABLED = "(true|false)"$/gm)].map(m => m[1]);
  assert.equal(values.length, 2, 'Entwicklung und Produktion setzen den Schalter ausdruecklich');
  const prodOn = toml.slice(toml.indexOf('[env.production.vars]')).match(/^VU_WATCHLIST_ALERTS_ENABLED = "(true|false)"$/m)[1] === 'true';
  const ui = read('konto/alarme.js').match(/^ {2}var ALARME_KONTO = (true|false);$/m);
  assert.ok(ui, 'Frontend-Schalter ALARME_KONTO in konto/alarme.js');
  assert.equal(ui[1] === 'true', prodOn, 'Frontend und Worker (Produktion) gemeinsam');
  const rolledOut = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).filter(f => /create table public\.alert_email_settings/.test(read('supabase/migrations/' + f)));
  assert.equal(rolledOut.length, prodOn ? 1 : 0, prodOn ? 'AN braucht die Migration in supabase/migrations/' : 'AUS: keine Migration, die automatisch ausrollt');
  if (!prodOn) {
    assert.ok(fs.existsSync(path.join(ROOT, 'supabase/prepared/watchlist_alerts.sql')), 'vorbereitet');
    assert.deepEqual(values, ['false', 'false'], 'ausgeliefert: AUS bis zur E-Mail-Abnahme');
  }
  assert.doesNotMatch(toml, /^VU_ALERT_LINK_SECRET\s*=/m, 'der Signaturschluessel ist ein Secret und steht nicht in wrangler.toml');
  // Der App-Push bleibt unberuehrt: die vorbereitete Migration fasst push_claim_daily und bestehende Tabellen nicht an.
  const sql = read(ALERT_SQL).replace(/--[^\n]*/g, '');
  assert.doesNotMatch(sql, /push_claim_daily|alter table public\.(user_settings|watchlist_items|plan_features)|insert into public\.plan_features/);
  for (const doc of ['docs/accounts/BREVO.md', 'docs/accounts/WATCHLIST.md', 'docs/accounts/FREIGABEN.md']) assert.match(read(doc), /VU_WATCHLIST_ALERTS_ENABLED/, doc);
});

// ------------------------------------------------------------------------------------------------ Eingaben
test('ALARME-4 Eingaben: Schwelle ist eine Zahl > 0 mit Obergrenze und hoechstens vier Nachkommastellen; Arten und Richtung abgeschlossen', () => {
  for (const ok of [0.0001, 1, 199.99, 12.3456, 1000000]) assert.equal(alerts.thresholdValue(ok), ok);
  for (const bad of [0, -1, 1000000.01, 1e9, NaN, Infinity, -Infinity, '200', null, undefined, {}, [200], true, 1.23456])
    assert.throws(() => alerts.thresholdValue(bad), e => e.state === 'THRESHOLD_INVALID', String(bad));
  assert.equal(alerts.direction('above'), 'above'); assert.equal(alerts.direction('below'), 'below');
  for (const bad of ['over', '', null, 'ABOVE']) assert.throws(() => alerts.direction(bad), e => e.state === 'THRESHOLD_DIRECTION_INVALID');
  assert.deepEqual(alerts.emailTypes({PRICE_MOVE: true, PRICE_THRESHOLD: false}), {PRICE_MOVE: true, PRICE_THRESHOLD: false});
  for (const bad of [null, [], 'x', {NEWSLETTER: true}, {PRICE_MOVE: 'ja'}, {WATCHLIST_NEWS: true}, {MARKET_REGIME_CHANGE: true}])
    assert.throws(() => alerts.emailTypes(bad), e => e.state === 'ALERT_TYPES_INVALID');
  // Dieselben Arten kennt die Datenbank (vorbereitete Migration) und die Oberflaeche.
  const sql = read(ALERT_SQL), ui = require('../../../konto/alarme.js');
  for (const k of alerts.EMAIL_TYPES) assert.match(sql, new RegExp("'" + k + "'"), k);
  assert.deepEqual(ui.TYPES.map(t => t.key).sort(), [...alerts.EMAIL_TYPES].sort());
});

// ------------------------------------------------------------------------------------------------ Schwellenlogik
test('ALARME-5 Schwelle: ueber/unter streng, nur ein neuerer Schluss, nur in der Waehrung der Schwelle, nur aktives Listing mit Kurs', () => {
  const t = (direction, threshold, checkedDate = '2026-11-25') => ({id: 't1', direction, threshold, currency: 'USD', checkedDate});
  const close = alerts.closeFor(shard([NVDA]), 'vu_abcdef');
  assert.deepEqual(close, {ticker: 'NVDA', close: 201.3, date: '2026-11-26', currency: 'USD'});
  assert.deepEqual(alerts.decide(t('above', 200), close), {id: 't1', fired: true, close: 201.3, date: '2026-11-26'});
  assert.equal(alerts.decide(t('above', 201.3), close).fired, false, 'gleich ist nicht ueber');
  assert.equal(alerts.decide(t('above', 250), close).fired, false);
  assert.equal(alerts.decide(t('below', 250), close).fired, true);
  assert.equal(alerts.decide(t('below', 201.3), close).fired, false, 'gleich ist nicht unter');
  assert.equal(alerts.decide(t('below', '250.0000'), close).fired, true, 'numeric aus der Datenbank kommt als Text');
  assert.equal(alerts.decide(t('above', 200, '2026-11-26'), close).fired, false, 'derselbe Schluss loest nicht noch einmal aus');
  assert.equal(alerts.decide(t('above', 200, null), close).fired, true);
  assert.equal(alerts.decide({...t('above', 200), currency: 'EUR'}, close).fired, false, 'andere Waehrung: kein Vergleich');
  assert.deepEqual(alerts.decide(t('above', 200), null), {id: 't1', fired: false, close: null, date: null}, 'kein Schluss: geprueft, nicht ausgeloest');
  assert.equal(alerts.decide({...t('sideways', 200)}, close).fired, false);
  // Kein Schluss ohne aktives Listing, Kurs, Stichtag oder Waehrung; fremde oder kaputte Dokumente zaehlen nicht.
  for (const row of [{...NVDA, act: 0}, {...NVDA, c: null}, {...NVDA, c: 0}, {...NVDA, c: '201.3'}, {...NVDA, cd: null}, {...NVDA, pu: null}, {...NVDA, i: 'vu_other1'}])
    assert.equal(alerts.closeFor(shard([row]), 'vu_abcdef'), null, JSON.stringify(row));
  assert.equal(alerts.closeFor({schemaVersion: 'x', cols: shard([NVDA]).cols}, 'vu_abcdef'), null);
  assert.equal(alerts.closeFor(null, 'vu_abcdef'), null);
});

test('ALARME-6 Split-Fall: die Schwelle bezieht sich auf den veroeffentlichten Schluss, ohne eigene Umrechnung', () => {
  // 4:1-Split: die Uebersicht veroeffentlicht nach dem Split 50,00 statt 200,00 (quant/engines/published-close.js: der letzte
  // Punkt der splitbereinigten Reihe ist der heutige Kurs). Der Worker rechnet nichts um und leitet keinen Kurs ab.
  const before = alerts.closeFor(shard([{...NVDA, c: 200, cd: '2026-11-25'}]), 'vu_abcdef');
  const after = alerts.closeFor(shard([{...NVDA, c: 50, cd: '2026-11-26'}]), 'vu_abcdef');
  const above = {id: 'a', direction: 'above', threshold: 220, currency: 'USD', checkedDate: '2026-11-24'};
  const below = {id: 'b', direction: 'below', threshold: 180, currency: 'USD', checkedDate: '2026-11-24'};
  assert.equal(alerts.decide(above, before).fired, false);
  assert.equal(alerts.decide(below, before).fired, false);
  assert.deepEqual(alerts.decide(below, after), {id: 'b', fired: true, close: 50, date: '2026-11-26'}, 'verglichen wird der veroeffentlichte Schluss');
  assert.equal(alerts.decide(above, after).fired, false);
  // ADR-002: keine zweite Preiswahrheit im Worker - keine Split-Faktoren, keine Kursreihe, nur die Uebersicht.
  const src = read('workers/vu-account/src/alerts.mjs').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(src, /splitFactor|adjClose|discover-series|tiingo/i);
  assert.match(read('workers/vu-account/src/alerts.mjs'), /published-close\.js, ADR-002/);
  assert.match(read('scripts/watchlist/build-summary.mjs'), /published-close/, 'die Uebersicht bezieht ihren Schluss aus published-close.js');
  // Die Scherbe wird ueber core/identity.js#shardKey gefunden (ADR-001), nicht ueber eine eigene Regel.
  assert.match(read('workers/vu-account/src/alerts.mjs'), /Identity\.shardKey\(/);
  assert.equal(Identity.shardKey('NVDA'), 'NV');
});

// Datenbank-Attrappe mit den Zustandsregeln der vorbereiteten Migration (alert_thresholds_pending/apply,
// price_threshold_reactivate); die echten Funktionen prueft supabase/tests/17_watchlist_alerts.sql gegen PostgreSQL.
function thresholdDb(rows) {
  const state = rows.map(r => ({active: true, triggeredDate: null, triggeredClose: null, ...r}));
  const rpcs = [];
  return {state, rpcs, reactivate: id => { const t = state.find(x => x.id === id); t.active = true; t.triggeredDate = null; t.triggeredClose = null; },
    service: {rpc: async (fn, args) => {
      rpcs.push(fn);
      if (fn === 'alert_thresholds_pending') return state.filter(t => t.active && (!t.checkedDate || t.checkedDate < args.p_as_of))
        .map(t => ({id: t.id, instrumentId: t.instrumentId, ticker: t.ticker, direction: t.direction, threshold: t.threshold, currency: t.currency, checkedDate: t.checkedDate}));
      if (fn === 'alert_thresholds_apply') {
        let fired = 0, checked = 0;
        for (const d of args.p_decisions) {
          const t = state.find(x => x.id === d.id);
          if (!t || !t.active) continue;
          const beyond = t.direction === 'above' ? d.close > t.threshold : d.close < t.threshold;
          if (d.fired && d.close > 0 && d.date <= args.p_as_of && d.date > (t.checkedDate || '') && beyond) {
            Object.assign(t, {active: false, triggeredDate: d.date, triggeredClose: d.close, checkedDate: d.date}); fired++;
          } else if ((t.checkedDate || '') < args.p_as_of) { t.checkedDate = args.p_as_of; checked++; }
        }
        return {fired, checked};
      }
      throw new Error('unerwartet: ' + fn);
    }}};
}
const summary = (asOf, shards) => async url => {
  const u = new URL(url);
  if (u.pathname.endsWith('/meta.json')) return res({schemaVersion: 'vu-watchlist-summary-1.0.0', sources: {price: {asOf}}});
  const key = u.pathname.split('/').pop().replace('.json', '');
  return shards[key] ? res(shards[key]) : new Response('', {status: 404});
};

test('ALARME-7 Pruefung im Cron: einmaliges Ausloesen, Wiederaktivierung nur durch das Konto, derselbe Schluss nie zweimal', async () => {
  const db = thresholdDb([
    {id: 'up', instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', threshold: 200, currency: 'USD', checkedDate: '2026-11-25'},
    {id: 'down', instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'below', threshold: 150, currency: 'USD', checkedDate: '2026-11-25'},
    {id: 'gone', instrumentId: 'vu_dddddd', ticker: 'NVXX', direction: 'above', threshold: 1, currency: 'USD', checkedDate: null}]);
  const day1 = summary('2026-11-26', {NV: shard([NVDA])});
  assert.deepEqual(await alerts.runThresholds({service: db.service, fetchImpl: day1, now: () => NOW}), {checked: 2, fired: 1});
  const up = db.state.find(t => t.id === 'up');
  assert.deepEqual([up.active, up.triggeredDate, up.triggeredClose], [false, '2026-11-26', 201.3], 'ausgeloest und ruht');
  assert.equal(db.state.find(t => t.id === 'down').active, true, 'nicht erreicht: bleibt aktiv');
  assert.equal(db.state.find(t => t.id === 'gone').checkedDate, '2026-11-26', 'Titel ohne Schluss: geprueft, nicht ausgeloest');
  // Zweiter Lauf am selben Kursstand: nichts offen, keine Scherbe geladen, keine Entscheidung.
  let fetched = 0;
  const counting = async url => { fetched++; return day1(url); };
  assert.deepEqual(await alerts.runThresholds({service: db.service, fetchImpl: counting, now: () => NOW}), {checked: 0, fired: 0});
  assert.equal(fetched, 1, 'nur meta.json');
  // Naechster Schluss weiter ueber der Schwelle: ruht weiter (einmalig).
  const day2 = summary('2026-11-27', {NV: shard([{...NVDA, c: 210, cd: '2026-11-27'}])});
  assert.deepEqual(await alerts.runThresholds({service: db.service, fetchImpl: day2, now: () => NOW}), {checked: 2, fired: 0});
  assert.equal(up.triggeredDate, '2026-11-26');
  // Wiederaktivierung durch das Konto: derselbe Schluss (27.11.) loest nicht aus, erst der naechste.
  db.reactivate('up'); up.checkedDate = '2026-11-27';
  assert.deepEqual(await alerts.runThresholds({service: db.service, fetchImpl: day2, now: () => NOW}), {checked: 0, fired: 0});
  const day3 = summary('2026-11-28', {NV: shard([{...NVDA, c: 205, cd: '2026-11-28'}])});
  assert.deepEqual(await alerts.runThresholds({service: db.service, fetchImpl: day3, now: () => Date.parse('2026-11-29T08:00:00Z')}), {checked: 2, fired: 1});
  assert.deepEqual([up.active, up.triggeredDate, up.triggeredClose], [false, '2026-11-28', 205]);
  // Ohne Kursstand oder mit einem Kursstand in der Zukunft: nichts lesen, nichts entscheiden.
  const none = {rpc: async () => { throw new Error('darf nicht aufgerufen werden'); }};
  assert.deepEqual(await alerts.runThresholds({service: none, fetchImpl: async () => new Response('', {status: 503}), now: () => NOW}), {skipped: 'PRICE_AS_OF_UNAVAILABLE'});
  assert.deepEqual(await alerts.runThresholds({service: none, fetchImpl: summary('2026-12-24', {}), now: () => NOW}), {skipped: 'PRICE_AS_OF_UNAVAILABLE'});
});

// ------------------------------------------------------------------------------------------------ Sammelmail
const EV = (n, patch = {}) => ({eventId: 'ev_' + String(n).padStart(16, '0'), instrumentId: 'vu_abcdef', ticker: 'NVDA', type: 'PRICE_MOVE', subtype: 'DAILY_UP_5',
  occurredAt: new Date(NOW - 3600e3).toISOString(), asOf: '2026-11-26', source: {ruleVersion: 'watchlist-events-1.5.0'}, evidence: {change: 0.0623}, ...patch});
const DOC = events => ({ruleVersion: 'watchlist-events-1.5.0', events});

test('ALARME-8 Auswahl fuer die Mail: nur gepruefte, frische, instrumentbezogene Ereignisse mit Kuerzel gehen an die Reservierung', () => {
  const events = [EV(1), EV(2, {type: 'EARNINGS', subtype: 'QUARTERLY_REPORT'}), EV(3, {occurredAt: new Date(NOW - 30 * 3600e3).toISOString()}),
    EV(4, {occurredAt: new Date(NOW - 49 * 3600e3).toISOString()}), EV(5, {occurredAt: new Date(NOW + 60e3).toISOString()}),
    EV(6, {ticker: null}), EV(7, {instrumentId: null}), EV(8, {type: 'WATCHLIST_NEWS'}), EV(9, {subtype: 'BUY_NOW'}),
    EV(10, {type: 'DATA_STATE_CHANGE', subtype: 'SOURCE_UPDATED'}), EV(11, {source: {ruleVersion: 'fremd'}}), EV(12, {asOf: null})];
  assert.deepEqual(alerts.mailEvents(DOC(events), NOW).map(e => e.eventId), [EV(1).eventId, EV(2).eventId, EV(3).eventId], '48-Stunden-Fenster, bekannte Arten, Kuerzel und Stichtag');
  assert.deepEqual(alerts.mailEvents({ruleVersion: 'watchlist-events-9.9.9', events}, NOW), [], 'fremde Regelversion');
  assert.deepEqual(alerts.mailEvents(null, NOW), []);
});

// Reservierung als Attrappe: je Konto die gewuenschten Arten (alert_email_settings) und die Titel der Watchlist; ein Konto
// hoechstens einmal je Tag (alert_email_log). Die echte Funktion prueft supabase/tests/17_watchlist_alerts.sql.
function mailDb(users) {
  const log = new Map(), rpcs = [];
  return {log, rpcs, service: {rpc: async (fn, args) => {
    rpcs.push([fn, args]);
    if (fn === 'alert_email_claim_daily') {
      const out = [];
      for (const u of users) {
        if (log.has(u.userId) || !u.confirmed || out.length >= args.p_limit || log.size >= args.p_daily_cap) continue;
        const eventIds = args.p_events.filter(e => u.watch.includes(e.instrumentId) && u.types[e.type] === true).map(e => e.eventId);
        const thresholds = u.types.PRICE_THRESHOLD === true ? (u.thresholds || []) : [];
        if (!eventIds.length && !thresholds.length) continue;
        log.set(u.userId, 'claimed');
        out.push({userId: u.userId, day: '2026-11-27', email: u.email, eventIds, thresholds});
      }
      return out;
    }
    if (fn === 'alert_email_result') { for (const r of args.p_results) log.set(r.userId, r.ok ? 'sent' : 'failed'); return args.p_results.length; }
    throw new Error('unerwartet: ' + fn);
  }}};
}
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333', D = '44444444-4444-4444-8444-444444444444';
const USERS = [
  {userId: A, email: 'a@example.test', confirmed: true, watch: ['vu_abcdef'], types: {PRICE_MOVE: true, PRICE_THRESHOLD: true},
    thresholds: [{id: 't1', ticker: 'NVDA', direction: 'above', threshold: 200, currency: 'USD', close: 201.3, date: '2026-11-26'}]},
  {userId: B, email: 'b@example.test', confirmed: true, watch: ['vu_abcdef'], types: {EARNINGS: true}},
  {userId: C, email: 'c@example.test', confirmed: false, watch: ['vu_abcdef'], types: {PRICE_MOVE: true}},   // Adresse nie bestaetigt
  {userId: D, email: 'd@example.test', confirmed: true, watch: ['vu_abcdef'], types: {}},                    // nur App gewuenscht
];
// Brevo als Attrappe: der Versandweg (createMailer) laeuft echt, nur die Anfrage endet hier.
function brevoStub({fail = () => false} = {}) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    const body = JSON.parse(init.body);
    sent.push(body);
    return fail(body) ? new Response('{}', {status: 500}) : res({messageId: 'x'});
  };
  return {sent, mailer: createMailer({apiKey: 'brevo-test', sender: 'konto@example.test', fetchImpl})};
}
const eventsFetch = doc => async url => (url === alerts.EVENTS_URL ? res(doc) : new Response('', {status: 404}));

test('ALARME-9 Sammelmail: eine Mail je Konto mit genau seinen Ereignissen und Schwellen, je Zustellweg; nichts an unbestaetigte Adressen', async () => {
  const cfg = loadConfig(ON), db = mailDb(USERS), brevo = brevoStub();
  const doc = DOC([EV(1), EV(2, {type: 'EARNINGS', subtype: 'QUARTERLY_REPORT'}), EV(3, {instrumentId: 'vu_ffffff', ticker: 'ZZZZ'})]);
  const r = await alerts.runAlertMails({cfg, service: db.service, mailer: brevo.mailer, fetchImpl: eventsFetch(doc), now: () => NOW});
  assert.deepEqual(r, {sent: 2, failed: 0});
  // An die Datenbank gehen nur Kennung, Instrument, Art und Zeitpunkt - keine Evidenz, kein Text.
  const claim = db.rpcs[0];
  assert.equal(claim[0], 'alert_email_claim_daily');
  assert.deepEqual(Object.keys(claim[1].p_events[0]).sort(), ['eventId', 'instrumentId', 'occurredAt', 'type']);
  assert.equal(claim[1].p_daily_cap, 250);
  // Genau zwei Empfaenger; je Konto EINE Mail (kein Einzelversand je Ereignis).
  assert.deepEqual(brevo.sent.map(m => m.to[0].email), ['a@example.test', 'b@example.test']);
  const [a, b] = brevo.sent;
  assert.match(a.textContent, /Tagesbewegung von mindestens 5 % \(\+6,2 % gegenüber dem Vortag\) \(Stand 26\.11\.2026\)/);
  assert.match(a.textContent, /Tagesschluss 201,30 USD liegt über deiner Schwelle 200,00 USD \(Stand 26\.11\.2026\)/);
  assert.doesNotMatch(a.textContent, /Quartalsbericht|ZZZZ/, 'A hat Quartalszahlen nicht per E-Mail gewuenscht, ZZZZ nicht auf der Watchlist');
  assert.match(b.textContent, /Neuer Quartalsbericht bei der SEC eingereicht/);
  assert.doesNotMatch(b.textContent, /Tagesbewegung|Schwelle 200/, 'B bekommt nur seine Art');
  // Abmeldelink je Konto, signiert; Kopfzeilen fuer die Ein-Klick-Abmeldung; eigenes Kennzeichen (kein Newsletter-Tag).
  for (const [mail, user] of [[a, A], [b, B]]) {
    const link = `${API}/alarme/abmelden?u=${user}&t=${await alerts.unsubscribeToken(SECRET, user)}`;
    assert.ok(mail.textContent.includes(link) && mail.htmlContent.includes(link.replace(/&/g, '&amp;')), 'Abmeldelink in Text und HTML');
    assert.deepEqual(mail.headers, {'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'});
    assert.deepEqual(mail.tags, ['vu-watchlist-alerts']);
    assert.equal(mail.sender.email, 'konto@example.test');
  }
  assert.equal(a.textContent.includes(await alerts.unsubscribeToken(SECRET, B)), false, 'kein fremder Abmeldelink');
  // Versandnachweis je Konto und Tag.
  assert.deepEqual([...db.log], [[A, 'sent'], [B, 'sent']]);
  assert.deepEqual(db.rpcs[1][1].p_results, [{userId: A, day: '2026-11-27', ok: true}, {userId: B, day: '2026-11-27', ok: true}]);
});

test('ALARME-10 Idempotenz: zweiter Lauf am selben Tag verschickt nichts; ein gescheiterter Versand wird am selben Tag nicht wiederholt', async () => {
  const cfg = loadConfig(ON), db = mailDb(USERS), brevo = brevoStub({fail: body => body.to[0].email === 'b@example.test'});
  const fetchImpl = eventsFetch(DOC([EV(1), EV(2, {type: 'EARNINGS', subtype: 'QUARTERLY_REPORT'})]));
  assert.deepEqual(await alerts.runAlertMails({cfg, service: db.service, mailer: brevo.mailer, fetchImpl, now: () => NOW}), {sent: 1, failed: 1});
  assert.deepEqual([...db.log], [[A, 'sent'], [B, 'failed']]);
  for (let i = 0; i < 3; i++) assert.deepEqual(await alerts.runAlertMails({cfg, service: db.service, mailer: brevo.mailer, fetchImpl, now: () => NOW + i * 600e3}), {sent: 0, failed: 0});
  assert.equal(brevo.sent.length, 2, 'je Konto hoechstens ein Versuch am Tag');
  assert.equal(db.rpcs.filter(([fn]) => fn === 'alert_email_result').length, 1, 'ohne Reservierung kein Ergebnis');
});

test('ALARME-11 Versand nur, wenn alles da ist: Absender, Brevo-Schluessel, Signaturschluessel, Uhrzeit; Schwellen auch ohne Ereignisdatei', async () => {
  const none = () => { throw new Error('darf nicht aufgerufen werden'); };
  const service = {rpc: none}, brevo = brevoStub();
  for (const env of [{...ON, VU_ALERT_LINK_SECRET: ''}, {...ON, VU_ALERT_LINK_SECRET: 'zu-kurz'}, {...ON, BREVO_API_KEY: ''}, {...ON, VU_MAIL_SENDER: ''}]) {
    const cfg = loadConfig(env);
    const mailer = createMailer({...cfg.mail, fetchImpl: none});
    assert.deepEqual(await alerts.runAlertMails({cfg, service, mailer, fetchImpl: none, now: () => NOW}), {skipped: 'ALERT_MAIL_NOT_CONFIGURED'});
  }
  // Vor der Versandstunde (Vorgabe 6 Uhr UTC): nichts lesen, nichts reservieren.
  const cfg = loadConfig(ON);
  assert.equal(cfg.alerts.mailHourUtc, 6); assert.equal(cfg.alerts.dailyCap, 250);
  assert.deepEqual(await alerts.runAlertMails({cfg, service, mailer: brevo.mailer, fetchImpl: none, now: () => Date.parse('2026-11-27T05:59:00Z')}), {skipped: 'BEFORE_MAIL_HOUR'});
  assert.equal(loadConfig({...ON, VU_ALERT_MAIL_HOUR_UTC: '25'}).alerts.mailHourUtc, 6, 'ungueltig -> Vorgabe');
  assert.equal(loadConfig({...ON, VU_ALERT_MAIL_HOUR_UTC: '0', VU_ALERT_MAIL_DAILY_CAP: '10'}).alerts.dailyCap, 10);
  // Ereignisdatei nicht erreichbar: ausgeloeste Kursschwellen kommen trotzdem.
  const db = mailDb([USERS[0]]);
  assert.deepEqual(await alerts.runAlertMails({cfg, service: db.service, mailer: brevo.mailer, fetchImpl: async () => new Response('', {status: 503}), now: () => NOW}), {sent: 1, failed: 0});
  assert.match(brevo.sent[0].textContent, /liegt über deiner Schwelle/);
  assert.equal(brevo.sent[0].subject, 'Watchlist: 1 Ereignis · 27.11.2026');
});

test('ALARME-12 Sammelmail-Aufbau: Pflicht-Hinweis wortgleich, Abmeldelink, Stichtag, Link zur Aktie, Impressum; keine verbotenen Wörter', () => {
  const notices = JSON.parse(read('assets/legal-notices.json'));
  assert.equal(ALERT_LEGAL_NOTICE, notices.notices.footer.text, 'wortgleich mit assets/legal-notices.json (notices.footer.text)');
  const every = [];
  for (const [type, subs] of Object.entries({PRICE_EVENT: ['NEW_52W_HIGH', 'VOLUME_SPIKE'], PRICE_MOVE: ['DAILY_UP_5', 'DAILY_DOWN_5'], EARNINGS: ['QUARTERLY_REPORT', 'ANNUAL_REPORT'],
    FUND_13F: ['NEW_POSITION'], ELLIOTT_CHANGE: ['READING_CHANGED', 'WAVE_CONFIRMED'], SUPERTRADER_SIGNAL: ['VALID_SIGNAL', 'VALID_SIGNAL_ENDED', 'STATE_CHANGED'],
    QUANT_CHANGE: ['FACTOR_BAND_UP', 'FACTOR_BAND_DOWN', 'DATA_QUALITY_CHANGED']}))
    for (const subtype of subs) every.push(EV(every.length + 1, {type, subtype, ticker: every.length % 2 ? 'BRK.B' : 'NVDA', evidence: {change: -0.071}}));
  for (const e of every) assert.ok(alertEventText(e), `${e.type}/${e.subtype} hat einen Satz`);
  assert.equal(alertEventText(EV(1, {subtype: 'BUY_NOW'})), null, 'unbekannte Unterart: kein Satz');
  const url = `${API}/alarme/abmelden?u=${A}&t=${'a'.repeat(64)}`;
  const mail = alertDigest({events: every, thresholds: [{ticker: 'NVDA', direction: 'below', threshold: 180, currency: 'USD', close: 50, date: '2026-11-26'}], day: '2026-11-27', unsubscribeUrl: url});
  assert.equal(mail.lines, every.length + 1);
  assert.equal(mail.subject, `Watchlist: ${every.length + 1} Ereignisse · 27.11.2026`);
  for (const part of [mail.text, mail.html]) {
    assert.ok(part.includes(part === mail.html ? ALERT_LEGAL_NOTICE.replace(/&/g, '&amp;') : ALERT_LEGAL_NOTICE), 'Pflicht-Hinweis');
    assert.ok(part.includes(part === mail.html ? url.replace(/&/g, '&amp;') : url), 'Abmeldelink');
    assert.match(part, /https:\/\/research\.visionuniverse\.de\/aktie\/#\/NVDA/);
    assert.match(part, /https:\/\/research\.visionuniverse\.de\/aktie\/#\/BRK\.B/);
    assert.match(part, /Stand 26\.11\.2026/);
    assert.match(part, /Sammelmail vom 27\.11\.2026/);
    assert.match(part, /kein Newsletter/);
    assert.match(part, /rechtliches\/impressum/); assert.match(part, /rechtliches\/datenschutz/); assert.match(part, /rechtliches\/risikohinweise/);
    assert.match(part, /RAM Consulting UG/);
    assert.match(part, /konto\/einstellungen\/#alarme/);
  }
  assert.match(mail.text, /Tagesschluss 50,00 USD liegt unter deiner Schwelle 180,00 USD/);
  // Supertrader: nicht freigegebene Methoden tragen das Pflicht-Etikett (assets/legal-notices.json, labels.research).
  assert.equal(notices.labels.research, 'Regel-Ergebnis, keine Prognose');
  assert.match(mail.text, /Erfüllt die Regel einer Methode · Regel-Ergebnis, keine Prognose/);
  assert.equal(alertEventText(EV(1, {type: 'SUPERTRADER_SIGNAL', subtype: 'VALID_SIGNAL', evidence: {released: true}})), 'Erfüllt die Regel einer Methode');
  // Wortwahl (docs/legal/WORTWAHL.md, assets/legal-notices.json wording): ausserhalb des Pflicht-Hinweises, der „keine …empfehlung“ sagt.
  const own = (mail.subject + '\n' + mail.text).replace(ALERT_LEGAL_NOTICE, '');
  assert.doesNotMatch(own, /kaufen|verkaufen|Kauf|Empfehl|empfohlen|Signal|Kursziel|Zielkurs|Kurspotenzial|garantiert|risikolos|Gewinner|Top-Pick|Geheimtipp|unterbewertet|Schnäppchen|Einstieg|Stop-Loss|Chance|jetzt handeln|solltest/i);
  assert.doesNotMatch(mail.html.replace(ALERT_LEGAL_NOTICE, ''), /kaufen|verkaufen|Empfehl|Signal|Kursziel|<script|onclick=|javascript:/i);
  // Fremde Texte kommen nicht in die Mail: nur Kuerzel im erlaubten Format, Evidenz nur als Zahl.
  const hostile = alertDigest({events: [EV(1, {ticker: '<img src=x>'}), EV(2, {evidence: {change: '<b>kaufen</b>'}})], day: '2026-11-27', unsubscribeUrl: url});
  assert.equal(hostile.lines, 1); assert.doesNotMatch(hostile.html, /<img|<b>kaufen/);
  // Nichts Zeigbares oder kein Abmeldelink: keine Mail.
  assert.equal(alertDigest({events: [EV(1, {subtype: 'BUY_NOW'})], day: '2026-11-27', unsubscribeUrl: url}), null);
  assert.equal(alertDigest({events: every, day: '2026-11-27', unsubscribeUrl: ''}), null, 'keine Mail ohne Abmeldelink');
  // Lange Listen: begrenzt, der Rest steht in der Watchlist.
  const many = alertDigest({events: Array.from({length: ALERT_MAIL_LINES + 5}, (_, n) => EV(n + 1)), day: '2026-11-27', unsubscribeUrl: url});
  assert.match(many.text, /Weitere 5 Ereignisse stehen in deiner Watchlist/);
});

// ------------------------------------------------------------------------------------------------ Abmeldelink
test('ALARME-13 Abmeldelink: HMAC-signiert und nicht erratbar; GET zeigt nur die Bestaetigung, POST meldet ab (auch Ein-Klick)', async () => {
  const cfg = loadConfig(ON), good = await alerts.unsubscribeToken(SECRET, USER);
  assert.match(good, /^[a-f0-9]{64}$/);
  assert.equal(await alerts.verifyUnsubscribe(cfg, USER, good), USER);
  assert.notEqual(await alerts.unsubscribeToken(SECRET, A), good, 'je Konto ein anderes Token');
  assert.notEqual(await alerts.unsubscribeToken(SECRET + 'x', USER), good, 'haengt am Schluessel');
  for (const [u, t] of [[A, good], [USER, good.replace(/.$/, c => (c === '0' ? '1' : '0'))], [USER, ''], [USER, null], ['x', good], [null, good], [USER, good.toUpperCase()]])
    assert.equal(await alerts.verifyUnsubscribe(cfg, u, t), null, `${u} ${String(t).slice(0, 8)}`);
  assert.equal(await alerts.verifyUnsubscribe(loadConfig({...ON, VU_ALERT_LINK_SECRET: ''}), USER, good), null, 'ohne Schluessel gilt kein Link');
  assert.equal(await alerts.unsubscribeUrl(cfg, USER), `${API}/alarme/abmelden?u=${USER}&t=${good}`);

  const a = app(ON);
  const page = await a.handle(new Request(`${API}/alarme/abmelden?u=${USER}&t=${good}`));
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /<form method="post" action="\/alarme\/abmelden">/); assert.match(html, /Abmelden<\/button>/);
  assert.deepEqual(a.rpcs, [], 'GET meldet nicht ab (Mail-Scanner oeffnen Links)');
  assert.equal((await a.handle(new Request(`${API}/alarme/abmelden?u=${USER}&t=${'0'.repeat(64)}`))).status, 400, 'falsche Signatur');
  assert.equal((await a.handle(new Request(`${API}/alarme/abmelden?u=${USER}&t=${'0'.repeat(64)}`, {method: 'POST'}))).status, 400);
  assert.deepEqual(a.rpcs, [], 'ohne gueltige Signatur keine Datenbank');
  // Formular der Bestaetigungsseite.
  const form = await a.handle(new Request(`${API}/alarme/abmelden`, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({u: USER, t: good}).toString()}));
  assert.equal(form.status, 200); assert.match(await form.text(), /keine Alarm-E-Mails mehr/);
  // Ein-Klick-Abmeldung des Mailprogramms (RFC 8058): POST auf den Link aus List-Unsubscribe, ohne Herkunft.
  const oneClick = await a.handle(new Request(`${API}/alarme/abmelden?u=${USER}&t=${good}`, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'List-Unsubscribe=One-Click'}));
  assert.equal(oneClick.status, 200);
  assert.deepEqual(a.rpcs, [['alert_email_unsubscribe', {p_user: USER}], ['alert_email_unsubscribe', {p_user: USER}]]);
});

// ------------------------------------------------------------------------------------------------ Routen (AN)
test('ALARME-14 AN: Zustellweg E-Mail nur mit ausdruecklicher Bestaetigung; Kursschwelle nur fuer Titel mit veroeffentlichtem Schluss', async () => {
  const a = app(ON, {shards: {NV: shard([NVDA, {i: 'vu_eeeeee', s: 'NVXX', act: 0, c: 3, cd: '2026-11-26', pu: 'USD'}])}});
  const o = await call(a, 'GET', '/v1/alerts');
  assert.equal(o.status, 200);
  assert.deepEqual(o.body.email.types, {}); assert.equal(o.body.email.available, true); assert.equal(o.body.email.maxPerDay, 1);
  assert.equal(o.body.email.consent.version, 'vu-alarm-mail-v1'); assert.match(o.body.email.consent.text, /kein Newsletter/i);
  assert.deepEqual(o.body.limits, {plan: 'free', thresholds: 100, max: 1000000});
  // Einschalten ohne Bestaetigung des Wortlauts: abgelehnt, nichts gespeichert. Ausschalten geht immer.
  assert.deepEqual((await call(a, 'PATCH', '/v1/alerts/email', {types: {PRICE_MOVE: true}})).body, {state: 'ALERT_CONSENT_REQUIRED'});
  assert.deepEqual((await call(a, 'PATCH', '/v1/alerts/email', {types: {NEWSLETTER: true}, consent: 'vu-alarm-mail-v1'})).body, {state: 'ALERT_TYPES_INVALID'});
  assert.equal(a.rpcs.some(([fn]) => fn === 'alert_email_set'), false);
  const saved = await call(a, 'PATCH', '/v1/alerts/email', {types: {PRICE_MOVE: true}, consent: 'vu-alarm-mail-v1'});
  assert.deepEqual([saved.status, saved.body.state, saved.body.email.types], [200, 'SAVED', {PRICE_MOVE: true}]);
  assert.equal((await call(a, 'PATCH', '/v1/alerts/email', {types: {PRICE_MOVE: false}})).status, 200);
  assert.deepEqual(a.rpcs.filter(([fn]) => fn === 'alert_email_set').map(([, b]) => b.p_version), ['vu-alarm-mail-v1', 'vu-alarm-mail-v1']);
  // Kursschwelle: Kuerzel, Waehrung und Stichtag kommen aus der Uebersicht, nicht vom Client.
  const added = await call(a, 'POST', '/v1/alerts/thresholds', {instrumentId: 'vu_abcdef', ticker: 'nvda', direction: 'above', value: 250});
  assert.equal(added.status, 201);
  assert.deepEqual(a.rpcs.find(([fn]) => fn === 'price_threshold_add')[1],
    {p_instrument: 'vu_abcdef', p_ticker: 'NVDA', p_direction: 'above', p_threshold: 250, p_currency: 'USD', p_close_date: '2026-11-26'});
  assert.deepEqual(added.body.lastClose, {close: 201.3, date: '2026-11-26', currency: 'USD'});
  assert.ok(a.calls.includes('https://research.visionuniverse.de/core/data/watchlist-summary-v1/rows/NV.json'), 'fester Ort der Auslieferung');
  const before = a.rpcs.length;
  for (const [body, state, status] of [
    [{instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', value: 0}, 'THRESHOLD_INVALID', 400],
    [{instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', value: '250'}, 'THRESHOLD_INVALID', 400],
    [{instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'above', value: 1e7}, 'THRESHOLD_INVALID', 400],
    [{instrumentId: 'vu_abcdef', ticker: 'NVDA', direction: 'hoch', value: 250}, 'THRESHOLD_DIRECTION_INVALID', 400],
    [{instrumentId: 'NVDA', ticker: 'NVDA', direction: 'above', value: 250}, 'INSTRUMENT_INVALID', 400],
    [{instrumentId: 'vu_abcdef', ticker: '../meta', direction: 'above', value: 250}, 'TICKER_INVALID', 400],
    [{instrumentId: 'vu_eeeeee', ticker: 'NVXX', direction: 'above', value: 250}, 'THRESHOLD_INSTRUMENT_UNAVAILABLE', 409],   // delistet
    [{instrumentId: 'vu_ffffff', ticker: 'NVDA', direction: 'above', value: 250}, 'THRESHOLD_INSTRUMENT_UNAVAILABLE', 409],   // nicht im Produktumfang
    [{instrumentId: 'vu_abcdef', ticker: 'ZZZZ', direction: 'above', value: 250}, 'THRESHOLD_INSTRUMENT_UNAVAILABLE', 409],   // Scherbe fehlt
  ]) {
    const r = await call(a, 'POST', '/v1/alerts/thresholds', body);
    assert.deepEqual([r.status, r.body.state], [status, state], JSON.stringify(body));
  }
  assert.equal(a.rpcs.length, before, 'ungueltige Eingaben erreichen die Datenbank nicht');
  assert.deepEqual((await call(a, 'POST', '/v1/alerts/thresholds/remove', {id: 'x'})).body, {state: 'THRESHOLD_ID_INVALID'});
  // Schreiben mit Cookie-Sitzung braucht Herkunft und Client-Kopf (CSRF) wie jede andere Route.
  const csrf = await a.handle(new Request(API + '/v1/alerts/email', {method: 'PATCH', headers: {'Content-Type': 'application/json', Cookie: 'a=b'}, body: '{}'}));
  assert.equal(csrf.status, 403);
});

test('ALARME-15 Trennung vom Newsletter und Datenschutz: eigener Wunsch, keine Brevo-Liste, keine Adresse in Protokollen oder im Repository', () => {
  const src = read('workers/vu-account/src/alerts.mjs'), sql = read(ALERT_SQL).replace(/--[^\n]*/g, '');
  // Kein Kontakt, keine Liste, keine Newsletter-Einwilligung: nur die Transaktionsmail ueber createMailer.
  assert.doesNotMatch(src.replace(/\/\/[^\n]*/g, ''), /brevo\.|marketing|newsletter(?!\.)|listIds|doubleOptin/i);
  assert.doesNotMatch(sql, /marketing_consents|marketing_emails|brevo_/);
  assert.match(sql, /consent_version/); assert.match(sql, /ALERT_CONSENT_REQUIRED/); assert.match(sql, /email_confirmed_at is not null/);
  // Der Versandnachweis haelt keine Adresse und keinen Inhalt.
  const log = sql.slice(sql.indexOf('create table public.alert_email_log'), sql.indexOf('alter table public.alert_email_log'));
  assert.doesNotMatch(log.replace(/alert_email_log/g, ''), /email|subject|body|content/);
  // Protokolle: nur feste Kennzeichen ohne Felder.
  for (const m of src.matchAll(/log\('error', '([A-Z_]+)', (\{[^}]*\})\)/g)) assert.equal(m[2], '{}', m[1]);
  assert.doesNotMatch(src, /console\./);
  // Zeilensicherheit in der vorbereiteten Migration: jede neue Tabelle mit RLS, Betriebsfunktionen nur fuer service_role.
  for (const t of ['alert_email_settings', 'alert_email_log', 'price_thresholds', 'alert_plan_limits'])
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), t);
  assert.match(sql, /revoke all on function public\.alert_thresholds_pending\(date, integer\), public\.alert_thresholds_apply\(jsonb, date\),\s*public\.alert_email_claim_daily\(jsonb, integer, integer\), public\.alert_email_result\(jsonb\) from public, anon, authenticated/);
});
