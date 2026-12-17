// Bucket vu-daten anlegen (17.12.2026, Owner-Freigabe im Chat: Speicher "vu-daten" fuer die Chart-Signale, kostenloser Rahmen).
// Genau EIN schreibender Aufruf: POST /accounts/{id}/r2/buckets {"name":"vu-daten"}, nur wenn er noch nicht existiert.
// Nur Branch claude/cf-diagnose (wird nicht gemergt). Kein Tokenwert, Konto-ID maskiert.
import {holen, kontoId} from './cloudflare-r2-rechte.mjs';
const BUCKET = 'vu-daten';
const token = process.env.CLOUDFLARE_API_TOKEN || '', konto = kontoId();
if (konto) console.log('::add-mask::' + konto);
if (!token || !konto) { console.error('Token oder Konto-ID fehlt'); process.exit(1); }
const vorher = await holen(token, `/accounts/${konto}/r2/buckets?per_page=100`);
if (!vorher.ok) { console.error('Buckets nicht lesbar: ' + vorher.status); process.exit(1); }
if ((vorher.result.buckets || []).some((b) => b.name === BUCKET)) console.log('Bucket ' + BUCKET + ' existiert bereits, nichts angelegt.');
else {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${konto}/r2/buckets`, {method: 'POST',
    headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json'}, body: JSON.stringify({name: BUCKET}), signal: AbortSignal.timeout(20000)});
  const b = await r.json().catch(() => null);
  console.log('Anlegen: HTTP ' + r.status + ' success=' + !!(b && b.success) + ' ' + JSON.stringify(b && b.errors ? b.errors.map((e) => e.code + ' ' + e.message) : []));
}
const nachher = await holen(token, `/accounts/${konto}/r2/buckets?per_page=100`);
console.log('Buckets jetzt: ' + JSON.stringify(nachher.ok ? nachher.result.buckets.map((b) => b.name) : nachher.status));
