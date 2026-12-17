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

export function createWorkerDriver({base, key, fetchImpl = fetch, batchBytes = 4 * 1024 * 1024, batchFiles = 64, concurrency = 4}) {
  if (!/^https:\/\/[a-z0-9.-]+$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(base))) throw Error('DATA_ORIGIN_WORKER_BASE_INVALID');
  if (!key) throw Error('DATA_ORIGIN_WORKER_KEY_MISSING');
  const url = (k) => base + '/' + k.split('/').map(encodeURIComponent).join('/');
  async function sende(gruppe) {
    const r = await fetchImpl(base + '/_batch', {method: 'POST', headers: {authorization: 'Bearer ' + key, 'content-type': 'application/octet-stream'}, body: rahmen(gruppe),
      signal: AbortSignal.timeout(120000)});
    if (!r.ok) throw Error('DATA_ORIGIN_WORKER_BATCH_' + r.status);
    return (await r.json()).stored || {};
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
