// Cloudflare-Token und R2: was darf der vorhandene Token, welche Buckets und Domains gibt es? (17.12.2026, Steuerung, R2-Pilot)
//
// NUR LESEN: ausschliesslich GET-Anfragen an api.cloudflare.com. Kein Tokenwert und keine Konto-ID in der Ausgabe (die Konto-ID
// wird vor jeder Ausgabe mit ::add-mask:: maskiert). Ausgegeben werden HTTP-Status, Namen (Buckets, Worker, Domains) und Zaehlungen.
// Aufruf (maintenance.yml, Teil cloudflare-r2-rechte): node scripts/core/cloudflare-r2-rechte.mjs [--out=<datei.json>]
//   Umgebung: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID (sonst aus VU_HISTORY_S3_ENDPOINT abgeleitet; der Endpunkt selbst wird nie benutzt)
import {writeFileSync, appendFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const ZONE = 'visionuniverse.de';
export const DATEN_HOST = 'daten.visionuniverse.de';
const API = 'https://api.cloudflare.com/client/v4';

/** Konto-ID: Secret oder aus dem Host des R2-Endpunkts (https://<32 hex>.r2.cloudflarestorage.com). */
export function kontoId(env = process.env) {
  const direkt = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (/^[0-9a-f]{32}$/i.test(direkt)) return direkt;
  const m = /^https:\/\/([0-9a-f]{32})\./i.exec(String(env.VU_HISTORY_S3_ENDPOINT || ''));
  return m ? m[1] : null;
}

/** Eine GET-Anfrage; nie eine andere Methode. Ergebnis ohne Kopfzeilen, ohne Token. */
export async function holen(token, path, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(API + path, {method: 'GET', headers: {authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(20000)});
    let body = null;
    try { body = await r.json(); } catch { body = null; }
    const errors = body && Array.isArray(body.errors) ? body.errors.map((e) => (e && e.code) + ' ' + String(e && e.message || '').slice(0, 80)) : [];
    return {status: r.status, ok: r.ok && !!(body && body.success !== false), result: body ? body.result : null, errors};
  } catch (e) {
    return {status: 0, ok: false, result: null, errors: [String(e && e.message || e).slice(0, 80)]};
  }
}

/** Der Bericht. Jede Pruefung: Name, HTTP-Status, ok, knappe Angaben. */
export async function pruefe({token, konto, fetchImpl = fetch}) {
  const zeilen = [];
  const merke = (name, r, angaben = {}) => { zeilen.push({pruefung: name, status: r.status, ok: r.ok, ...angaben, ...(r.ok ? {} : {fehler: r.errors.slice(0, 2)})}); return r; };
  if (!token) return {schema: 'vu-cloudflare-r2-rechte-1', token: false, zeilen};

  const user = merke('Token gueltig (Nutzer-Token, /user/tokens/verify)', await holen(token, '/user/tokens/verify', fetchImpl),
    {});
  let tokenId = user.ok && user.result ? user.result.id : null, tokenArt = user.ok ? 'user' : null;
  if (!user.ok && konto) {
    const acc = merke('Token gueltig (Konto-Token, /accounts/…/tokens/verify)', await holen(token, `/accounts/${konto}/tokens/verify`, fetchImpl));
    if (acc.ok && acc.result) { tokenId = acc.result.id; tokenArt = 'account'; }
  }
  const status = tokenArt ? (tokenArt === 'user' ? user : null) : null;
  if (status && status.result) zeilen[0].tokenStatus = status.result.status || null;
  if (tokenId) {
    const pfad = tokenArt === 'user' ? `/user/tokens/${tokenId}` : `/accounts/${konto}/tokens/${tokenId}`;
    const t = await holen(token, pfad, fetchImpl);
    const rechte = t.ok && t.result && Array.isArray(t.result.policies)
      ? [...new Set(t.result.policies.flatMap((p) => (p.permission_groups || []).map((g) => (p.effect === 'deny' ? 'NICHT ' : '') + g.name)))].sort() : null;
    merke('Rechte des Tokens lesen (braucht "API Tokens Read")', t, {rechte, ablauf: t.ok && t.result ? t.result.expires_on || null : null});
  }
  if (!konto) { zeilen.push({pruefung: 'Konto-ID', status: 0, ok: false, fehler: ['weder CLOUDFLARE_ACCOUNT_ID noch ableitbar']}); return {schema: 'vu-cloudflare-r2-rechte-1', token: true, tokenArt, zeilen}; }

  const buckets = await holen(token, `/accounts/${konto}/r2/buckets?per_page=100`, fetchImpl);
  const liste = buckets.ok && buckets.result ? (buckets.result.buckets || []) : [];
  merke('R2-Buckets lesen', buckets, {buckets: liste.map((b) => ({name: b.name, angelegt: b.creation_date || null, ort: b.location || null}))});
  for (const b of liste) {
    const n = encodeURIComponent(b.name);
    const cd = await holen(token, `/accounts/${konto}/r2/buckets/${n}/domains/custom`, fetchImpl);
    merke('Custom Domains von ' + b.name, cd, {domains: cd.ok && cd.result ? (cd.result.domains || []).map((d) => ({domain: d.domain, aktiv: d.enabled, status: d.status && (d.status.ssl || d.status.ownership) || null})) : null});
    const md = await holen(token, `/accounts/${konto}/r2/buckets/${n}/domains/managed`, fetchImpl);
    merke('r2.dev-Zugang von ' + b.name, md, {r2dev: md.ok && md.result ? !!md.result.enabled : null});
    const cors = await holen(token, `/accounts/${konto}/r2/buckets/${n}/cors`, fetchImpl);
    merke('CORS von ' + b.name, cors, {regeln: cors.ok && cors.result ? (cors.result.rules || []).length : null});
  }

  const zone = await holen(token, `/zones?name=${ZONE}`, fetchImpl);
  const z = zone.ok && Array.isArray(zone.result) ? zone.result[0] : null;
  merke('Zone ' + ZONE + ' lesen', zone, {gefunden: !!z, zoneStatus: z ? z.status : null, zoneRechte: z && Array.isArray(z.permissions) ? z.permissions.filter((p) => /dns|worker|zone:read|zone:edit|ssl/i.test(p)).sort() : null});
  if (z) {
    const dns = await holen(token, `/zones/${z.id}/dns_records?name=${DATEN_HOST}`, fetchImpl);
    merke('DNS ' + DATEN_HOST, dns, {eintraege: dns.ok && Array.isArray(dns.result) ? dns.result.map((d) => d.type) : null});
    const routes = await holen(token, `/zones/${z.id}/workers/routes`, fetchImpl);
    merke('Worker-Routen der Zone', routes, {routen: routes.ok && Array.isArray(routes.result) ? routes.result.map((r) => r.pattern + ' -> ' + (r.script || '-')) : null});
  }
  const ws = await holen(token, `/accounts/${konto}/workers/scripts`, fetchImpl);
  merke('Worker lesen', ws, {worker: ws.ok && Array.isArray(ws.result) ? ws.result.map((w) => w.id).sort() : null});
  const dom = await holen(token, `/accounts/${konto}/workers/domains`, fetchImpl);
  merke('Worker Custom Domains', dom, {domains: dom.ok && Array.isArray(dom.result) ? dom.result.map((d) => d.hostname + ' -> ' + d.service) : null});
  return {schema: 'vu-cloudflare-r2-rechte-1', token: true, tokenArt, zeilen};
}

export function zusammenfassung(bericht) {
  const z = ['### Cloudflare-Token und R2 (nur GET)', '', '| Pruefung | HTTP | ok | Angaben |', '|---|---|---|---|'];
  for (const r of bericht.zeilen) {
    const {pruefung, status, ok, ...rest} = r;
    z.push(`| ${pruefung} | ${status} | ${ok ? 'ja' : 'nein'} | ${JSON.stringify(rest).replace(/\|/g, '/').slice(0, 900)} |`);
  }
  return z.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const konto = kontoId();
  if (konto) console.log('::add-mask::' + konto);
  const bericht = await pruefe({token: process.env.CLOUDFLARE_API_TOKEN || '', konto});
  const text = JSON.stringify(bericht, null, 1);
  if (konto && text.includes(konto)) throw Error('KONTO_ID_IM_BERICHT');
  if (process.env.CLOUDFLARE_API_TOKEN && text.includes(process.env.CLOUDFLARE_API_TOKEN)) throw Error('TOKEN_IM_BERICHT');
  console.log(text);
  const out = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
  if (out) writeFileSync(out, text + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, zusammenfassung(bericht));
}
