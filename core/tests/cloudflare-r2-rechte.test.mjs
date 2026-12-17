/* CR: Cloudflare-Token und R2 nur lesen (17.12.2026, R2-Pilot). Nachgestellt mit einem Fake-fetch: nur GET, kein Tokenwert und keine
   Konto-ID im Bericht, Buckets/Domains/Rechte werden gelesen, ein 403 wird berichtet statt abzubrechen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pruefe, kontoId, zusammenfassung} from '../../scripts/core/cloudflare-r2-rechte.mjs';

const TOKEN = 'tok_' + 'x'.repeat(36), KONTO = 'a'.repeat(32), ZONE = 'z'.repeat(32);
function fake(log) {
  return async (url, init) => {
    log.push([init.method, url]);
    const p = url.replace('https://api.cloudflare.com/client/v4', '');
    const ok = (result) => ({ok: true, status: 200, json: async () => ({success: true, result})});
    if (p === '/user/tokens/verify') return ok({id: 'tid', status: 'active'});
    if (p === '/user/tokens/tid') return {ok: false, status: 403, json: async () => ({success: false, errors: [{code: 9109, message: 'Unauthorized'}]})};
    if (p.startsWith(`/accounts/${KONTO}/r2/buckets?`)) return ok({buckets: [{name: 'vu-history', creation_date: '2026-09-01'}]});
    if (p.endsWith('/domains/custom')) return ok({domains: []});
    if (p.endsWith('/domains/managed')) return ok({enabled: false});
    if (p.endsWith('/cors')) return {ok: false, status: 404, json: async () => ({success: false, errors: [{code: 10059, message: 'no cors'}]})};
    if (p === '/zones?name=visionuniverse.de') return ok([{id: ZONE, status: 'active', permissions: ['#dns_records:edit', '#worker:edit', '#zone:read']}]);
    if (p.startsWith(`/zones/${ZONE}/dns_records`)) return ok([]);
    if (p === `/zones/${ZONE}/workers/routes`) return ok([{pattern: 'live.visionuniverse.de/*', script: 'vu-live'}]);
    if (p === `/accounts/${KONTO}/workers/scripts`) return ok([{id: 'vu-live'}, {id: 'vu-intraday-waker'}]);
    if (p === `/accounts/${KONTO}/workers/domains`) return ok([]);
    return {ok: false, status: 404, json: async () => ({success: false, errors: [{code: 7003, message: 'nf'}]})};
  };
}

test('CR-1 nur GET, Bericht ohne Token und ohne Konto-ID, Rechte-403 wird berichtet', async () => {
  const log = [];
  const b = await pruefe({token: TOKEN, konto: KONTO, fetchImpl: fake(log)});
  assert.ok(log.length >= 10);
  assert.deepEqual([...new Set(log.map((l) => l[0]))], ['GET']);
  const text = JSON.stringify(b) + zusammenfassung(b);
  assert.ok(!text.includes(TOKEN) && !text.includes(KONTO) && !text.includes(ZONE));
  const z = Object.fromEntries(b.zeilen.map((r) => [r.pruefung, r]));
  assert.equal(z['Token gueltig (Nutzer-Token, /user/tokens/verify)'].ok, true);
  assert.equal(z['Rechte des Tokens lesen (braucht "API Tokens Read")'].status, 403);
  assert.deepEqual(z['R2-Buckets lesen'].buckets.map((x) => x.name), ['vu-history']);
  assert.equal(z['CORS von vu-history'].status, 404);
  assert.deepEqual(z['Worker lesen'].worker, ['vu-intraday-waker', 'vu-live']);
  assert.equal(z['Zone visionuniverse.de lesen'].gefunden, true);
});

test('CR-2 Konto-ID aus dem Secret oder dem Endpunkt; ohne Token keine Anfrage; Skript ohne schreibende Methode', async () => {
  assert.equal(kontoId({CLOUDFLARE_ACCOUNT_ID: KONTO}), KONTO);
  assert.equal(kontoId({VU_HISTORY_S3_ENDPOINT: `https://${KONTO}.r2.cloudflarestorage.com`}), KONTO);
  assert.equal(kontoId({}), null);
  const log = [];
  assert.deepEqual((await pruefe({token: '', konto: KONTO, fetchImpl: fake(log)})).zeilen, []);
  assert.equal(log.length, 0);
  const src = readFileSync(new URL('../../scripts/core/cloudflare-r2-rechte.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /method:\s*['"](POST|PUT|PATCH|DELETE)/);
  const wf = readFileSync(new URL('../../.github/workflows/maintenance.yml', import.meta.url), 'utf8');
  const job = wf.slice(wf.indexOf('\n  cloudflare-r2-rechte:'), wf.indexOf('\n  # --- tiingo-scale'));
  assert.match(job, /permissions: \{contents: read\}/);
  assert.doesNotMatch(job, /VU_HISTORY_S3_(BUCKET|ACCESS_KEY_ID|SECRET_ACCESS_KEY|REGION)/, 'lizenzierte Rohdaten-Ablage bleibt unberuehrt: nur der Endpunkt-Host fuer die Konto-ID');
  assert.match(wf, /cloudflare_r2_rechte: \$\{\{ steps\.wahl\.outputs\.cloudflare_r2_rechte \}\}/, 'Ausgang der Auswahl');
});
