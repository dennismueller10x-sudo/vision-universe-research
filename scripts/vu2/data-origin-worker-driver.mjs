// Treiber fuer den Objektspeicher hinter workers/vu-daten (daten.visionuniverse.de), 17.12.2026.
// Kein eigener S3-Schluessel: geschrieben wird ueber POST /_batch am Worker (UPLOAD_KEY = HMAC von CLOUDFLARE_API_TOKEN),
// gelesen ueber die oeffentlichen GET/HEAD-Pfade. Gebuendelt, weil jede Anfrage ein Worker-Aufruf ist (Kontingent).
import {createHmac} from 'node:crypto';

export const UPLOAD_KEY_CONTEXT = 'vu-daten-upload-v1';
/** Derselbe Schluessel, den deploy.yml (Teil daten-worker) als Worker-Secret UPLOAD_KEY hinterlegt. */
export const uploadKey = (token) => createHmac('sha256', String(token)).update(UPLOAD_KEY_CONTEXT).digest('hex');

/** Rahmen fuer POST /_batch: [4 Byte Laenge][Kopf-JSON][Bytes] je Datei. */
export function rahmen(items) {
  const teile = [];
  for (const it of items) {
    const body = Buffer.from(it.bytes);
    const kopf = Buffer.from(JSON.stringify({key: it.key, contentType: it.contentType, cacheControl: it.cacheControl, size: body.length}));
    const n = Buffer.alloc(4); n.writeUInt32BE(kopf.length);
    teile.push(n, kopf, body);
  }
  return Buffer.concat(teile);
}

/* Wiederholung je Buendel (19.12.2026, drei Voll-Releases mit DATA_ORIGIN_WORKER_BATCH_500 beim Neuschreiben aller 5.764 Dateien):
   5xx, 429 und Netz-/Zeitfehler sind voruebergehend; 4xx (Schluessel, Rahmen, Berechtigung) nicht. Ein Buendel ist idempotent
   (gleiche Schluessel, gleiche Bytes), eine Wiederholung schreibt also nur noch einmal dasselbe. */
export const RETRY_DELAYS_MS = [2000, 8000, 30000];
const voruebergehend = (status) => status === 429 || status >= 500;
const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));

export function createWorkerDriver({base, key, fetchImpl = fetch, batchBytes = 4 * 1024 * 1024, batchFiles = 64, concurrency = 4, retryDelays = RETRY_DELAYS_MS, sleep = schlafen, log = (m) => process.stderr.write(m + '\n')}) {
  if (!/^https:\/\/[a-z0-9.-]+$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(base))) throw Error('DATA_ORIGIN_WORKER_BASE_INVALID');
  if (!key) throw Error('DATA_ORIGIN_WORKER_KEY_MISSING');
  const url = (k) => base + '/' + k.split('/').map(encodeURIComponent).join('/');
  async function sendeEinmal(body) {
    const r = await fetchImpl(base + '/_batch', {method: 'POST', headers: {authorization: 'Bearer ' + key, 'content-type': 'application/octet-stream'}, body,
      signal: AbortSignal.timeout(120000)});
    if (r.ok) return {ok: true, stored: (await r.json()).stored || {}};
    let grund = ''; try { grund = (await r.text()).slice(0, 300); } catch { /* ohne Text */ }
    return {ok: false, status: r.status, grund};
  }
  async function sende(gruppe) {
    const body = rahmen(gruppe);
    for (let versuch = 0; ; versuch++) {
      let res;
      try { res = await sendeEinmal(body); } catch (e) { res = {ok: false, status: 0, grund: String(e && e.message || e).slice(0, 300)}; }
      if (res.ok) return res.stored;
      const nochmal = (res.status === 0 || voruebergehend(res.status)) && versuch < retryDelays.length;
      log('data-origin worker: Buendel (' + gruppe.length + ' Dateien, ab ' + gruppe[0].key + ') HTTP ' + res.status + (res.grund ? ' ' + res.grund : '') +
        (nochmal ? '; Wiederholung ' + (versuch + 1) + '/' + retryDelays.length + ' in ' + retryDelays[versuch] / 1000 + ' s' : ''));
      if (!nochmal) throw Error('DATA_ORIGIN_WORKER_BATCH_' + res.status);
      await sleep(retryDelays[versuch]);
    }
  }
  async function putMany(items) {
    const gruppen = []; let g = [], n = 0;
    for (const it of items) {
      const len = Buffer.byteLength(it.bytes);
      if (g.length && (n + len > batchBytes || g.length >= batchFiles)) { gruppen.push(g); g = []; n = 0; }
      g.push(it); n += len;
    }
    if (g.length) gruppen.push(g);
    const stored = {}; let next = 0;
    await Promise.all(Array.from({length: Math.min(concurrency, gruppen.length)}, async () => {
      while (next < gruppen.length) Object.assign(stored, await sende(gruppen[next++]));
    }));
    return stored;
  }
  return {
    putMany,
    async put(k, bytes, opts = {}) {
      const s = await putMany([{key: k, bytes, contentType: opts.contentType, cacheControl: opts.cacheControl}]);
      if (s[k] !== Buffer.byteLength(bytes)) throw Error('DATA_ORIGIN_VERIFY_FAILED:' + k);
    },
    async get(k) {
      const r = await fetchImpl(url(k), {method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(60000)});
      if (r.status === 404) return null;
      if (!r.ok) throw Error('DATA_ORIGIN_WORKER_GET_' + r.status);
      return Buffer.from(await r.arrayBuffer());
    },
    async head(k) {
      const r = await fetchImpl(url(k), {method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(30000)});
      if (r.status === 404) return null;
      if (!r.ok) throw Error('DATA_ORIGIN_WORKER_HEAD_' + r.status);
      return {size: Number(r.headers.get('content-length'))};
    }
  };
}
