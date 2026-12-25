// Analysten-Ratings (Benzinga): Lesen nur angemeldet, Sicht aus Einzelmeldungen, Betriebswege nur mit Bearer-Schluessel.
// Synthetische Fixture (TI-1): erfundene Banken und Kursziele.
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {base64UrlEncode} from '../src/crypto.mjs';
import {createApp} from '../src/index.mjs';
import {summarize, bucket, actionDe, history} from '../src/analysts.mjs';

const SUPA = 'https://proj.supabase.co', API = 'https://konto.example.test', USER = '0d3a3c3e-4444-4222-8333-444455556666';
const ENV = {SUPABASE_URL: SUPA, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: 'sb_secret_test',
  VU_ACCOUNT_API_ORIGIN: API, VU_SITE_ORIGIN: 'https://research.visionuniverse.de'};
const KEY = 'ingest-test-key-0123456789';
const ROWS = [
  {date: '2026-12-18', firm: 'Beispielbank Nord', firmId: 'f1', action: 'Maintains', actionPt: 'Raises', ratingPrior: 'Buy', rating: 'Buy', ptPrior: 165, pt: 190, currency: 'USD'},
  {date: '2026-12-11', firm: 'Musterhaus', firmId: 'f2', action: 'Upgrades', actionPt: 'Raises', ratingPrior: 'Neutral', rating: 'Overweight', ptPrior: 145, pt: 185, currency: 'USD'},
  {date: '2026-11-20', firm: 'Fiktiv & Co.', firmId: 'f3', action: 'Downgrades', actionPt: 'Lowers', ratingPrior: 'Hold', rating: 'Underperform', ptPrior: 135, pt: 110, currency: 'USD'},
  {date: '2026-06-01', firm: 'Beispielbank Nord', firmId: 'f1', action: 'Maintains', actionPt: 'Raises', rating: 'Buy', pt: 160, currency: 'USD'},
  {date: '2026-05-01', firm: 'Alt AG', firmId: 'f4', action: 'Terminates', rating: 'Hold', pt: 999, currency: 'USD'},
];

const keys = await webcrypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const JWK = {...(await webcrypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1', alg: 'ES256'};
async function token(sub) {
  const enc = o => base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)));
  const h = enc({alg: 'ES256', kid: 'k1', typ: 'JWT'});
  const p = enc({iss: SUPA + '/auth/v1', aud: 'authenticated', role: 'authenticated', sub, exp: Math.floor(Date.now() / 1000) + 600});
  const s = await webcrypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${base64UrlEncode(s)}`;
}
function app(env) {
  const calls = [];
  const res = body => new Response(JSON.stringify(body), {headers: {'Content-Type': 'application/json'}});
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url); const body = init.body ? JSON.parse(init.body) : {};
    calls.push([u.pathname, init.headers?.Authorization?.startsWith('Bearer ey') ? 'user' : 'service', body]);
    if (u.pathname === '/auth/v1/.well-known/jwks.json') return res({keys: [JWK]});
    if (u.pathname === '/rest/v1/rpc/analyst_ratings_for') return res(body.p_ticker === 'NVDA' ? ROWS : []);
    if (u.pathname === '/rest/v1/rpc/analyst_ratings_ingest') return res(body.p_rows.length);
    if (u.pathname === '/rest/v1/rpc/analyst_sync_state') return res({monthDelta: 30, rows: 5});
    if (u.pathname === '/rest/v1/rpc/analyst_sync_record') return res({monthDelta: 30 + body.p_credits});
    if (u.pathname === '/rest/v1/rpc/analyst_coverage') return res(1);
    return new Response('{"message":"unexpected"}', {status: 500});
  };
  return {...createApp({env, fetchImpl, log: () => {}}), calls};
}
async function call(a, method, p, {body, auth} = {}) {
  const headers = {};
  if (auth === 'user') headers.Authorization = 'Bearer ' + await token(USER); else if (auth) headers.Authorization = 'Bearer ' + auth;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await a.handle(new Request(API + p, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  return {status: r.status, body: await r.json(), cache: r.headers.get('Cache-Control')};
}

test('AN-1 Einstufung und Aktion auf Deutsch', () => {
  assert.equal(bucket('Overweight'), 'buy'); assert.equal(bucket('Market Perform'), 'hold'); assert.equal(bucket('Underweight'), 'sell'); assert.equal(bucket('Speculative'), null);
  assert.equal(actionDe('Upgrades'), 'Hochgestuft'); assert.equal(actionDe('Maintains', 'Lowers'), 'Kursziel gesenkt'); assert.equal(actionDe('Initiates Coverage On'), 'Neu aufgenommen');
});

test('AN-2 Sicht: je Bank die juengste Meldung, eingestellte Banken zaehlen nicht', () => {
  const s = summarize(ROWS);
  assert.deepEqual(s.target, {low: 110, high: 190, mean: 161.67, median: 185, count: 3});
  assert.deepEqual(s.counts, {buy: 2, hold: 0, sell: 1});
  assert.equal(s.firms, 3); assert.equal(s.ratings, 5); assert.equal(s.asOf, '2026-12-18');
  assert.deepEqual(s.changes[1], {date: '2026-12-11', firm: 'Musterhaus', action: 'Hochgestuft', ratingPrior: 'hold', rating: 'buy', ptPrior: 145, pt: 185});
  assert.deepEqual(summarize([]).target, null);
});

test('AN-6 Verlauf: Kursziel-Punkte, Wochenband ab 3 Banken, Konsens je Monatsende', () => {
  const h = history(ROWS, '2026-12-22');
  assert.equal(h.points.length, 5); assert.deepEqual(h.points[0], {date: '2026-05-01', pt: 999});
  assert.equal(h.weeks.length, 53);
  const last = h.weeks.at(-1);
  assert.deepEqual([last.low, last.mean, last.high], [110, 161.67, 190], 'eingestellte Bank zaehlt nicht');
  assert.ok(h.weeks.filter(w => w.date < '2026-11-20').every(w => w.mean === null), 'unter 3 Banken kein Band');
  assert.equal(h.consensus.length, 12);
  assert.deepEqual(h.consensus.at(-1), {month: '2026-12', buy: 2, hold: 0, sell: 1});
  assert.deepEqual(h.consensus.find(m => m.month === '2026-11'), {month: '2026-11', buy: 1, hold: 0, sell: 1}, 'Musterhaus erst im Dezember');
  assert.deepEqual(h.consensus.find(m => m.month === '2026-05'), {month: '2026-05', buy: 0, hold: 0, sell: 0}, 'eingestellt');
  assert.deepEqual(h.consensus.find(m => m.month === '2026-06'), {month: '2026-06', buy: 1, hold: 0, sell: 0});
  const s = summarize(ROWS, '2026-12-22'); assert.ok(s.points && s.weeks && s.consensus);
});

test('AN-3 Lesen nur angemeldet, privat, mit Nutzer-JWT', async () => {
  const a = app(ENV);
  assert.deepEqual((await call(a, 'GET', '/v1/analysts/NVDA')).status, 401);
  const r = await call(a, 'GET', '/v1/analysts/nvda', {auth: 'user'});
  assert.equal(r.status, 200); assert.equal(r.body.ticker, 'NVDA'); assert.equal(r.body.thirdParty, true); assert.equal(r.cache, 'private, no-store');
  assert.equal(a.calls.find(c => c[0] === '/rest/v1/rpc/analyst_ratings_for')[1], 'user');
  assert.equal((await call(a, 'GET', '/v1/analysts/NV%DA', {auth: 'user'})).status, 404);
  assert.equal((await call(a, 'POST', '/v1/analysts/NVDA', {auth: 'user'})).status, 405);
});

test('AN-4 Betriebswege: ohne Secret 503, falscher Schluessel 401, richtiger Schluessel liefert an', async () => {
  assert.deepEqual((await call(app(ENV), 'GET', '/v1/internal/analysts/state', {auth: KEY})).body, {state: 'ANALYSTS_INGEST_NOT_CONFIGURED'});
  const a = app({...ENV, VU_ANALYSTS_INGEST_KEY: KEY});
  assert.equal((await call(a, 'GET', '/v1/internal/analysts/state', {auth: 'falsch'})).status, 401);
  assert.equal((await call(a, 'GET', '/v1/internal/analysts/state', {auth: 'user'})).status, 401, 'Nutzer-Sitzung reicht nicht');
  assert.deepEqual((await call(a, 'GET', '/v1/internal/analysts/state', {auth: KEY})).body, {monthDelta: 30, rows: 5});
  assert.deepEqual((await call(a, 'POST', '/v1/internal/analysts/ingest', {auth: KEY, body: {rows: [{id: 'x'}, {id: 'y'}]}})).body, {stored: 2});
  assert.equal((await call(a, 'POST', '/v1/internal/analysts/ingest', {auth: KEY, body: {rows: 'x'}})).status, 400);
  assert.deepEqual((await call(a, 'POST', '/v1/internal/analysts/record', {auth: KEY, body: {kind: 'delta', credits: 30, rows: 2, maxUpdated: 1}})).body, {monthDelta: 60});
  assert.equal((await call(a, 'POST', '/v1/internal/analysts/record', {auth: KEY, body: {kind: 'x', credits: 30}})).status, 400);
  assert.deepEqual((await call(a, 'POST', '/v1/internal/analysts/coverage', {auth: KEY, body: {tickers: ['NVDA', 'AAPL', 'bad ticker']}})).body, {requested: 2, covered: 1});
  assert.ok(a.calls.filter(c => c[0].startsWith('/rest/v1/rpc/analyst_')).every(c => c[1] === 'service'));
});

test('AN-5 Secret mit Zeilenumbruch am Rand: Worker und Lauf vergleichen den getrimmten Wert', async () => {
  const a = app({...ENV, VU_ANALYSTS_INGEST_KEY: KEY + '\n'});
  assert.deepEqual((await call(a, 'GET', '/v1/internal/analysts/state', {auth: KEY})).body, {monthDelta: 30, rows: 5});
  assert.equal((await call(a, 'GET', '/v1/internal/analysts/state', {auth: 'falsch'})).status, 401);
});
