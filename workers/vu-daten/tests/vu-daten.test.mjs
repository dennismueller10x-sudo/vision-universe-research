/* VD: workers/vu-daten (daten.visionuniverse.de, Owner-Freigabe 17.12.2026: nur Chart-Signale). In-Memory-R2, echter Worker-Code,
   echter Treiber und echtes data-origin.mjs#publish/strip/confirm ueber den Worker. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import worker, {erlaubterSchluessel, zerlege} from '../src/index.mjs';
import {createWorkerDriver, uploadKey, rahmen} from '../../../scripts/vu2/data-origin-worker-driver.mjs';
import {REGISTRY, publish, strip, confirm, POINTER_PATH} from '../../../scripts/vu2/data-origin.mjs';

const R = 'https://research.visionuniverse.de', B = 'https://daten.visionuniverse.de';
const TS = 'quant/data/product/technical-signals-v1/';

function fakeR2() {
  const m = new Map();
  const obj = (k, v, body) => ({key: k, size: v.bytes.length, httpEtag: '"' + v.bytes.length + '-' + k.length + '"',
    writeHttpMetadata(h) { if (v.ct) h.set('content-type', v.ct); if (v.cc) h.set('cache-control', v.cc); }, ...(body ? {body: v.bytes} : {})});
  return {
    m,
    async put(k, bytes, o) { const v = {bytes: new Uint8Array(bytes), ct: o.httpMetadata.contentType, cc: o.httpMetadata.cacheControl}; m.set(k, v); return obj(k, v); },
    async get(k, o) { const v = m.get(k); if (!v) return null; const inm = o && o.onlyIf && o.onlyIf.get && o.onlyIf.get('if-none-match'); return obj(k, v, inm !== obj(k, v).httpEtag); },
    async head(k) { const v = m.get(k); return v ? obj(k, v) : null; }
  };
}
const umgebung = (token = 't0ken') => ({DATEN: fakeR2(), ALLOWED_ORIGIN: R, UPLOAD_KEY: uploadKey(token)});
const ueber = (env) => async (url, init = {}) => worker.fetch(new Request(url, init), env);

test('VD-1 nur Chart-Signale: Schluessel-Freigabe und Rahmen', () => {
  for (const k of ['site/live.json', 'site/slot-0/manifest.json', 'site/slot-1/' + TS + 'by-ticker/NVDA.json.gz', 'site/slot-0/' + TS + 'signals-5.json.gz', 'site/slot-0/' + TS + 'summary.json'])
    assert.equal(erlaubterSchluessel(k), true, k);
  for (const k of ['site/slot-0/discover/data/stocks/US_REAL/NVDA.json', 'site/slot-2/' + TS + 'a.json', 'site/slot-0/' + TS + '../x.json', 'vision-universe-history/x', 'site/slot-0/' + TS + 'a.js', 'live.json', 'site/slot-0/' + TS + '.hidden.json'])
    assert.equal(erlaubterSchluessel(k), false, k);
  const teile = zerlege(rahmen([{key: 'site/live.json', bytes: Buffer.from('{}'), contentType: 'application/json'}]));
  assert.equal(teile.length, 1); assert.equal(teile[0].body.length, 2);
  assert.throws(() => zerlege(rahmen([{key: 'site/slot-0/quant/data/x.json', bytes: Buffer.from('{}')}])), /SCHLUESSEL_NICHT_ERLAUBT/);
  assert.throws(() => zerlege(Buffer.from([0, 0, 0, 9, 1])), /KOPF_UNGUELTIG/);
});

test('VD-2 Lesen: CORS nur fuer research, ETag/304, 404 ausserhalb; Schreiben nur mit Schluessel', async () => {
  const env = umgebung(), f = ueber(env);
  const key = 'site/slot-0/' + TS + 'by-ticker/NVDA.json.gz';
  assert.equal((await f(B + '/_batch', {method: 'POST', body: rahmen([{key, bytes: Buffer.from('gz')}])})).status, 403);
  assert.equal((await f(B + '/_batch', {method: 'POST', headers: {authorization: 'Bearer falsch'}, body: rahmen([{key, bytes: Buffer.from('gz')}])})).status, 403);
  const ok = await f(B + '/_batch', {method: 'POST', headers: {authorization: 'Bearer ' + uploadKey('t0ken')}, body: rahmen([{key, bytes: Buffer.from('gzip'), contentType: 'application/gzip', cacheControl: 'public, max-age=600'}])});
  assert.deepEqual(await ok.json(), {stored: {[key]: 4}});
  const g = await f(B + '/' + key, {headers: {origin: R}});
  assert.equal(g.status, 200); assert.equal(g.headers.get('access-control-allow-origin'), R); assert.equal(g.headers.get('cache-control'), 'public, max-age=600');
  assert.equal(g.headers.get('content-type'), 'application/gzip'); assert.equal(Buffer.from(await g.arrayBuffer()).toString(), 'gzip');
  const fremd = await f(B + '/' + key, {headers: {origin: 'https://fremd.example'}});
  assert.equal(fremd.status, 200); assert.equal(fremd.headers.get('access-control-allow-origin'), null); assert.equal(fremd.headers.get('vary'), 'Origin');
  // Lokaler Pruefstand des Produktions-Smoke (http://127.0.0.1:<Port>): CORS erlaubt; aehnliche Fremdherkuenfte nicht.
  for (const lokal of ['http://127.0.0.1:40119', 'http://localhost:8080']) {
    const r = await f(B + '/' + key, {headers: {origin: lokal}}); assert.equal(r.headers.get('access-control-allow-origin'), lokal, lokal);
  }
  for (const nein of ['https://127.0.0.1:40119', 'http://127.0.0.1.fremd.example:80', 'http://localhost', 'http://10.0.0.1:80', 'https://research.visionuniverse.de.fremd.example']) {
    const r = await f(B + '/' + key, {headers: {origin: nein}}); assert.equal(r.headers.get('access-control-allow-origin'), null, nein);
  }
  assert.equal((await f(B + '/' + key, {headers: {'if-none-match': g.headers.get('etag')}})).status, 304);
  const h = await f(B + '/' + key, {method: 'HEAD'}); assert.equal(h.status, 200); assert.equal(h.headers.get('content-length'), '4');
  assert.equal((await f(B + '/site/slot-0/discover/data/stocks/US_REAL/NVDA.json')).status, 404);
  assert.equal((await f(B + '/' + key, {method: 'PUT'})).status, 405);
  const pre = await f(B + '/' + key, {method: 'OPTIONS', headers: {origin: R}}); assert.equal(pre.status, 204); assert.match(pre.headers.get('access-control-allow-methods'), /GET/);
});

test('VD-3 data-origin ueber den Worker: publish (gebuendelt), Zeiger, strip, confirm; Pilot nur technical-signals-v1', async () => {
  const env = umgebung(), calls = [];
  const fetchImpl = async (url, init = {}) => { calls.push((init.method || 'GET') + ' ' + new URL(url).pathname); return ueber(env)(url, init); };
  const driver = createWorkerDriver({base: B, key: uploadKey('t0ken'), fetchImpl, batchFiles: 64});
  const dir = mkdtempSync(join(tmpdir(), 'vd-')), site = join(dir, 'site');
  const put = (p, b) => { mkdirSync(dirname(join(site, p)), {recursive: true}); writeFileSync(join(site, p), b); };
  for (let i = 0; i < 130; i++) put(TS + 'by-ticker/T' + i + '.json.gz', Buffer.from('gz' + i));
  put(TS + 'summary.json', '{"n":130}');
  put('discover/data/stocks/US_REAL/NVDA.json', '{"bleibt":true}');
  put('index.html', '<!doctype html><html><head></head><body></body></html>');
  const reg = {...REGISTRY, enabled: true, strip: true, base: B};
  try {
    const p = await publish({site, driver, registry: reg});
    assert.equal(p.status, 'PUBLISHED'); assert.equal(p.files, 131); assert.equal(p.uploaded, 131);
    assert.equal(calls.filter((c) => c === 'POST /_batch').length, 4, '131 Dateien in 3 Buendeln zu 64 + Manifest');
    assert.equal(calls.filter((c) => c.startsWith('HEAD')).length, 0, 'kein HEAD je Datei');
    assert.equal(env.DATEN.m.has('site/slot-0/discover/data/stocks/US_REAL/NVDA.json'), false, 'nur der Pilotbaum');
    assert.equal(JSON.parse(readFileSync(join(site, POINTER_PATH), 'utf8')).base, B + '/site/slot-0');
    const s = strip({site, state: p.manifest, registry: reg});
    assert.equal(s.status, 'STRIPPED'); assert.equal(existsSync(join(site, TS)), false); assert.equal(existsSync(join(site, 'discover/data/stocks/US_REAL/NVDA.json')), true);
    assert.deepEqual(await confirm({site, driver, registry: reg}), {status: 'CONFIRMED', slot: 0, generation: p.generation});
    assert.equal(JSON.parse(Buffer.from(env.DATEN.m.get('site/live.json').bytes).toString()).slot, 0);
    // Unveraenderter zweiter Lauf in die andere Ablage: dort ist noch nichts, also alles; ein dritter Lauf zurueck in Ablage 0: nichts.
    for (let i = 0; i < 130; i++) put(TS + 'by-ticker/T' + i + '.json.gz', Buffer.from('gz' + i));
    put(TS + 'summary.json', '{"n":130}');
    const q = await publish({site, driver, registry: {...reg, strip: false}});
    assert.equal(q.slot, 1); assert.equal(q.uploaded, 131);
    await confirm({site, driver, registry: reg});
    calls.length = 0;
    const r = await publish({site, driver, registry: {...reg, strip: false}});
    assert.equal(r.slot, 0); assert.equal(r.uploaded, 0, 'nur Geaendertes'); assert.equal(calls.filter((c) => c === 'POST /_batch').length, 1, 'nur das Manifest');
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('VD-4 Treiber und Verdrahtung: Schluessel nur abgeleitet, Fehler laut, deploy.yml und pages-release', async () => {
  assert.equal(uploadKey('abc'), uploadKey('abc')); assert.notEqual(uploadKey('abc'), uploadKey('abd')); assert.match(uploadKey('x'), /^[0-9a-f]{64}$/);
  assert.throws(() => createWorkerDriver({base: 'http://daten.visionuniverse.de', key: 'k'}), /BASE_INVALID/);
  assert.throws(() => createWorkerDriver({base: B, key: ''}), /KEY_MISSING/);
  const d = createWorkerDriver({base: B, key: 'k', fetchImpl: async () => new Response('x', {status: 500})});
  await assert.rejects(d.putMany([{key: 'site/live.json', bytes: Buffer.from('{}')}]), /BATCH_500/);
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /bucket_name = "vu-daten"/); assert.doesNotMatch(toml.replace(/^#.*$/gm, ""), /vision-universe-history/);
  assert.match(toml, /pattern = "daten\.visionuniverse\.de", custom_domain = true/); assert.doesNotMatch(toml.replace(/^#.*$/gm, ""), /usage_model/);
  const dep = readFileSync(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const job = dep.slice(dep.indexOf('\n  daten-worker:'));
  assert.match(job, /update\("vu-daten-upload-v1"\)/);
  assert.match(job, /case "\$c" in 000\|5\?\?\)/, 'Smoke wartet, bis die neue Domain keine 5xx mehr liefert (Lauf 50067787083)'); assert.match(job, /secret put UPLOAD_KEY/); assert.doesNotMatch(job, /VU_HISTORY_S3_(BUCKET|ACCESS_KEY_ID|SECRET_ACCESS_KEY)/);
  const pr = readFileSync(new URL('../../../.github/workflows/pages-release.yml', import.meta.url), 'utf8');
  assert.match(pr, /data-origin\.mjs publish --site="\$SITE_ROOT" --worker/); assert.match(pr, /data-origin\.mjs confirm --site="\$P" --worker/);
  assert.doesNotMatch(pr, /VU_DATA_ORIGIN_S3_/);
});
