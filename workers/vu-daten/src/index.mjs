/* =========================================================================
   VISION UNIVERSE — workers/vu-daten (daten.visionuniverse.de)

   Liefert die Datenbaeume des R2-Piloten aus dem Bucket vu-daten aus (core/registry/data-origin.json) und nimmt
   die Veroeffentlichung aus pages-release.yml entgegen (scripts/vu2/data-origin.mjs, Treiber worker).

   Owner-Freigabe 17.12.2026: nur die Chart-Signale (quant/data/product/technical-signals-v1/). Deshalb nimmt der
   Worker ausschliesslich Schluessel dieser Form an und liefert nur diese aus:
     site/live.json
     site/slot-0|1/manifest.json
     site/slot-0|1/quant/data/product/technical-signals-v1/<datei>.json(.gz)

   GET/HEAD  oeffentlich lesbar (wie heute auf GitHub Pages), CORS nur fuer ALLOWED_ORIGIN, ETag/304.
   POST /_batch  Rahmen: [4 Byte Laenge][Kopf-JSON {key, contentType, cacheControl, size}][size Bytes] ...
                 Authorization: Bearer <UPLOAD_KEY>. Antwort {stored: {key: size}} aus dem R2-Ergebnis (nicht aus dem Kopf).
   ========================================================================= */
export const KEY = /^site\/(?:live\.json|slot-[01]\/(?:manifest\.json|quant\/data\/product\/technical-signals-v1\/[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*\.json(?:\.gz)?))$/;
export const MAX_BODY = 50 * 1024 * 1024;
const DEFAULT_CACHE = 'public, max-age=600';

export function erlaubterSchluessel(key) {
  return typeof key === 'string' && KEY.test(key) && !key.includes('..') && !key.includes('//');
}

/* Lokaler Pruefstand: der Produktions-Smoke in pages-release.yml laedt das fertige Paket von http://127.0.0.1:<Port>.
   Die Daten sind oeffentlich (GET ohne Anmeldung, wie auf GitHub Pages), CORS ohne Credentials; die Loopback-Herkunft
   gibt also nichts frei, was nicht ohnehin lesbar ist. Ohne sie meldet der Browser im Smoke einen CORS-Fehler, und
   jeder Voll-Release bricht ab (17.12.2026, Laeufe 50161667037/50163507580). */
const PRUEFSTAND = /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/;
export function erlaubteHerkunft(o, env) { return !!o && (o === env.ALLOWED_ORIGIN || PRUEFSTAND.test(o)); }

function cors(req, env, h = new Headers()) {
  h.set('vary', 'Origin');
  const o = req.headers.get('origin');
  if (erlaubteHerkunft(o, env)) {
    h.set('access-control-allow-origin', o);
    h.set('access-control-allow-methods', 'GET, HEAD');
    h.set('access-control-max-age', '3600');
  }
  return h;
}

function gleich(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Zerlegt den Rahmen. Wirft bei jeder Unstimmigkeit (Laenge, JSON, Schluessel). */
export function zerlege(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [];
  let i = 0;
  while (i < u8.length) {
    if (i + 4 > u8.length) throw Error('RAHMEN_KURZ');
    const n = dv.getUint32(i); i += 4;
    if (n > 4096 || i + n > u8.length) throw Error('KOPF_UNGUELTIG');
    const kopf = JSON.parse(new TextDecoder().decode(u8.subarray(i, i + n))); i += n;
    if (!erlaubterSchluessel(kopf.key)) throw Error('SCHLUESSEL_NICHT_ERLAUBT:' + String(kopf.key).slice(0, 120));
    if (!Number.isSafeInteger(kopf.size) || kopf.size < 0 || i + kopf.size > u8.length) throw Error('GROESSE_UNGUELTIG');
    out.push({key: kopf.key, contentType: String(kopf.contentType || 'application/octet-stream').slice(0, 100),
      cacheControl: String(kopf.cacheControl || DEFAULT_CACHE).slice(0, 100), body: u8.subarray(i, i + kopf.size)});
    i += kopf.size;
  }
  return out;
}

async function batch(req, env) {
  const auth = req.headers.get('authorization') || '';
  if (!env.UPLOAD_KEY || !gleich(auth, 'Bearer ' + env.UPLOAD_KEY)) return new Response('forbidden', {status: 403});
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return new Response('too large', {status: 413});
  let teile;
  try { teile = zerlege(await req.arrayBuffer()); } catch (e) { return new Response(String(e.message || e), {status: 400}); }
  const stored = {};
  for (const t of teile) {
    /* Ein R2-Fehler beim Schreiben (19.12.2026: drei Laeufe mit nacktem 500) wird hier gefangen und als 503 mit Grund gemeldet:
       der Treiber wiederholt den Buendel dann mit Backoff, und das Protokoll nennt Schluessel und Fehler statt eines leeren 500. */
    let obj;
    try { obj = await env.DATEN.put(t.key, t.body, {httpMetadata: {contentType: t.contentType, cacheControl: t.cacheControl}}); }
    catch (e) { return Response.json({error: 'R2_PUT_FAILED', key: t.key, message: String(e && e.message || e).slice(0, 300), stored}, {status: 503}); }
    stored[t.key] = obj ? obj.size : null;
  }
  return Response.json({stored});
}

async function lesen(req, env) {
  const url = new URL(req.url), key = decodeURIComponent(url.pathname.slice(1));
  const h = cors(req, env);
  if (!erlaubterSchluessel(key)) return new Response('not found', {status: 404, headers: h});
  const kopf = req.method === 'HEAD';
  const obj = kopf ? await env.DATEN.head(key) : await env.DATEN.get(key, {onlyIf: req.headers});
  if (!obj) return new Response('not found', {status: 404, headers: h});
  if (obj.writeHttpMetadata) obj.writeHttpMetadata(h);
  if (!h.get('cache-control')) h.set('cache-control', DEFAULT_CACHE);
  h.set('etag', obj.httpEtag);
  h.set('content-length', String(obj.size));
  h.set('x-content-type-options', 'nosniff');
  if (kopf) return new Response(null, {status: 200, headers: h});
  if (!('body' in obj) || obj.body === undefined || obj.body === null) { h.delete('content-length'); return new Response(null, {status: 304, headers: h}); }
  return new Response(obj.body, {status: 200, headers: h});
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/_batch') return batch(req, env);
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors(req, env)});
    if (req.method === 'GET' || req.method === 'HEAD') return lesen(req, env);
    return new Response('method not allowed', {status: 405, headers: {allow: 'GET, HEAD, OPTIONS'}});
  }
};
