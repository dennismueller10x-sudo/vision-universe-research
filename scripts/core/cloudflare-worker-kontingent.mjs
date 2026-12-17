// Worker-Kontingent lesen (17.12.2026, Steuerung, nur Branch claude/cf-diagnose, wird nicht gemergt). NUR LESEN:
// GraphQL-Analytics (Abfrage, keine Mutation) der Worker-Aufrufe je Tag und Skript ueber 7 Tage; Plan per GET, soweit lesbar.
// Kein Tokenwert, Konto-ID maskiert; Ausgabe nur Status, Namen, Zahlen. Legt nichts an.
import {appendFileSync} from 'node:fs';
import {holen, kontoId} from './cloudflare-r2-rechte.mjs';

const token = process.env.CLOUDFLARE_API_TOKEN || '';
const konto = kontoId();
if (konto) console.log('::add-mask::' + konto);
const out = [];
const zeige = (k, v) => { out.push([k, v]); console.log(k + ': ' + JSON.stringify(v)); };
if (!token || !konto) { zeige('Abbruch', 'Token oder Konto-ID fehlt'); process.exit(1); }

const QUERY = `query($a:String!,$von:Date!,$bis:Date!){viewer{accounts(filter:{accountTag:$a}){
  workersInvocationsAdaptive(limit:5000,filter:{date_geq:$von,date_leq:$bis}){sum{requests errors subrequests} dimensions{date scriptName}}}}}`;
if (/\bmutation\b/i.test(QUERY)) throw Error('NUR_ABFRAGE');
const bis = new Date(), von = new Date(bis.getTime() - 7 * 864e5);
const g = await fetch('https://api.cloudflare.com/client/v4/graphql', {method: 'POST', headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json'},
  body: JSON.stringify({query: QUERY, variables: {a: konto, von: von.toISOString().slice(0, 10), bis: bis.toISOString().slice(0, 10)}}), signal: AbortSignal.timeout(30000)});
let gj = null; try { gj = await g.json(); } catch { gj = null; }
const rows = gj && gj.data && gj.data.viewer && gj.data.viewer.accounts && gj.data.viewer.accounts[0] ? gj.data.viewer.accounts[0].workersInvocationsAdaptive : null;
if (!rows) zeige('Worker-Analytics', {status: g.status, fehler: gj && gj.errors ? gj.errors.map((e) => String(e.message).slice(0, 120)).slice(0, 2) : null});
else {
  const tage = {}, skripte = {}, fehler = {};
  for (const r of rows) {
    const d = r.dimensions.date, s = r.dimensions.scriptName;
    tage[d] = (tage[d] || 0) + r.sum.requests; fehler[d] = (fehler[d] || 0) + r.sum.errors;
    (skripte[s] ||= {})[d] = (skripte[s][d] || 0) + r.sum.requests;
  }
  zeige('Worker-Aufrufe je Tag (alle Skripte, UTC)', Object.fromEntries(Object.entries(tage).sort()));
  zeige('Fehler je Tag', Object.fromEntries(Object.entries(fehler).sort()));
  zeige('Worker-Aufrufe je Skript und Tag', skripte);
}
for (const p of [`/accounts/${konto}/subscriptions`, `/accounts/${konto}/workers/account-settings`, `/accounts/${konto}`]) {
  const r = await holen(token, p);
  let info = null;
  if (r.ok && Array.isArray(r.result)) info = r.result.map((s) => ({produkt: s.product && (s.product.name || s.product.public_name) || null, plan: s.rate_plan ? s.rate_plan.public_name || s.rate_plan.id : null, status: s.state || null}));
  else if (r.ok && r.result) info = Object.fromEntries(Object.entries(r.result).filter(([k]) => /plan|usage|model|type|settings/i.test(k)));
  zeige('GET ' + p.replace(konto, '…'), {status: r.status, ok: r.ok, info, fehler: r.ok ? null : r.errors.slice(0, 1)});
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Worker-Kontingent (nur lesen)\n\n' + out.map(([k, v]) => '- **' + k + '**: `' + JSON.stringify(v).slice(0, 2000) + '`').join('\n') + '\n');
