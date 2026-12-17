#!/usr/bin/env node
/* Worker-Kontingent des Cloudflare-Kontos (17.12.2026, Steuerung). NUR LESEN.

   Alle Worker des Kontos (vu-live pollt je offenem Tab alle 30 s, dazu Wecker, Konto, Social, Ask und spaeter vu-daten) teilen sich
   das Tageskontingent. Im Free-Plan sind das 100.000 Aufrufe je UTC-Tag; danach scheitern Anfragen. Der Plan ist mit dem vorhandenen
   Token nicht lesbar (/subscriptions 403), deshalb rechnet die Pruefung gegen das Free-Kontingent.

   Gemessen (GraphQL workersInvocationsAdaptive, nur Abfrage): die letzten 14 vollstaendigen UTC-Tage, je Tag und Skript.
     ROT (Alarm)   ein Tag ueber 70 % des Kontingents
     Stufe 2       des R2-Piloten (strip) nur, wenn der Spitzentag der 14 Tage unter 50 % liegt oder der Plan Paid ist
                   (core/registry/data-origin.json, RUNBOOK §14); die Pruefung meldet beides.
   Baseline 10.-16.12.2026: 4.713-8.657 Aufrufe je Tag (Spitze 8,7 %).

   Aufruf: CLOUDFLARE_API_TOKEN=… VU_HISTORY_S3_ENDPOINT=… node scripts/ci/worker-kontingent.mjs [--out=<bericht.txt>]
   Ausgabe: GITHUB_OUTPUT ergebnis=success|failure (pipeline-alarm, Quelle worker-kontingent). Exit 0, ausser die Messung scheitert. */
import {appendFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const KONTINGENT = 100000;
export const ALARM_ANTEIL = 0.7;
export const STUFE2_ANTEIL = 0.5;
export const TAGE = 14;

/** Konto-ID aus dem Host des R2-Endpunkts (wie deploy.yml); keine Schluessel. */
export function kontoId(env = process.env) {
  const d = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (/^[0-9a-f]{32}$/i.test(d)) return d;
  const m = /^https:\/\/([0-9a-f]{32})\./i.exec(String(env.VU_HISTORY_S3_ENDPOINT || ''));
  return m ? m[1] : null;
}

/** rows: [{sum:{requests}, dimensions:{date, scriptName}}]; heute (UTC) zaehlt nicht mit (unvollstaendig). */
export function beurteile(rows, {heute = new Date().toISOString().slice(0, 10), kontingent = KONTINGENT} = {}) {
  const tage = {}, skripte = {};
  for (const r of rows || []) {
    const d = r.dimensions.date;
    if (d >= heute) continue;
    tage[d] = (tage[d] || 0) + (r.sum.requests || 0);
    (skripte[r.dimensions.scriptName] ||= {})[d] = ((skripte[r.dimensions.scriptName] || {})[d] || 0) + (r.sum.requests || 0);
  }
  const liste = Object.entries(tage).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!liste.length) return {ergebnis: 'failure', grund: 'Keine Worker-Aufrufe gemessen (Analytics leer).', tage: {}, skripte};
  const [spitzeTag, spitze] = liste.reduce((m, x) => (x[1] > m[1] ? x : m));
  const ueber = liste.filter(([, n]) => n > ALARM_ANTEIL * kontingent);
  const anteil = (n) => (100 * n / kontingent).toFixed(1) + ' %';
  const stufe2 = spitze < STUFE2_ANTEIL * kontingent;
  return {
    ergebnis: ueber.length ? 'failure' : 'success',
    grund: ueber.length
      ? `Worker-Aufrufe ueber ${ALARM_ANTEIL * 100} % des Free-Kontingents (${kontingent}/Tag): ` + ueber.map(([d, n]) => `${d} ${n} (${anteil(n)})`).join(', ')
      : `Spitze der letzten ${liste.length} Tage: ${spitzeTag} ${spitze} Aufrufe (${anteil(spitze)} des Free-Kontingents).`,
    spitze: {tag: spitzeTag, aufrufe: spitze, anteil: spitze / kontingent},
    stufe2Erlaubt: stufe2,
    stufe2: stufe2 ? `Stufe 2 (strip) nach Kontingent moeglich: Spitze unter ${STUFE2_ANTEIL * 100} %.` : `Stufe 2 (strip) NICHT ohne Paid-Plan: Spitze ${anteil(spitze)} >= ${STUFE2_ANTEIL * 100} %.`,
    tage: Object.fromEntries(liste), skripte,
  };
}

export const QUERY = `query($a:String!,$von:Date!,$bis:Date!){viewer{accounts(filter:{accountTag:$a}){
  workersInvocationsAdaptive(limit:10000,filter:{date_geq:$von,date_leq:$bis}){sum{requests} dimensions{date scriptName}}}}}`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const token = process.env.CLOUDFLARE_API_TOKEN || '', konto = kontoId();
  if (konto) console.log('::add-mask::' + konto);
  if (!token || !konto) { console.error('Token oder Konto-ID fehlt.'); process.exit(1); }
  if (/\bmutation\b/i.test(QUERY)) throw Error('NUR_ABFRAGE');
  const bis = new Date(), von = new Date(bis.getTime() - (TAGE + 1) * 864e5);
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {method: 'POST', headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json'},
    body: JSON.stringify({query: QUERY, variables: {a: konto, von: von.toISOString().slice(0, 10), bis: bis.toISOString().slice(0, 10)}}), signal: AbortSignal.timeout(30000)});
  const j = await r.json().catch(() => null);
  const rows = j && j.data && j.data.viewer && j.data.viewer.accounts && j.data.viewer.accounts[0] ? j.data.viewer.accounts[0].workersInvocationsAdaptive : null;
  if (!rows) { console.error('Analytics nicht lesbar: HTTP ' + r.status + ' ' + JSON.stringify(j && j.errors ? j.errors.map((e) => e.message) : null).slice(0, 200)); process.exit(1); }
  const u = beurteile(rows);
  const text = [u.grund, u.stufe2 || '', 'Je Tag: ' + JSON.stringify(u.tage), 'Je Skript: ' + JSON.stringify(u.skripte)].join('\n');
  if (text.includes(konto) || text.includes(token)) throw Error('GEHEIMNIS_IM_BERICHT');
  console.log(text);
  const out = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
  if (out) writeFileSync(out, text + '\n');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'ergebnis=' + u.ergebnis + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Worker-Kontingent\n\n' + text.replace(/\n/g, '\n\n') + '\n');
}
