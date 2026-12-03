/* Taeglicher Quellenregister-Audit im Takt 03 UTC (Steuerung 29.11.2026): liefert den Anteil "vom Betreiber blockiert" (robots.txt HTTP 403/401).
   Gemessen am 29.11.: der Audit kostet hoechstens etwa 1 min (Lesen des Quellenregisters, kein Abruf). Er laeuft als EIGENER Schritt NACH dem
   Refresh-Schritt (refresh-run.mjs, Belegdatei, bleibt unveraendert) mit `--registry-only`, Zeitlimit 5 min, und laesst den Takt nie rot werden:
   scheitert er oder laeuft er ins Zeitlimit, fehlt die Datei und der Health-Lauf meldet blockedByOperator als "nicht erhoben".
   Die Datei reist im Gesundheitsartefakt des Takts (kein neuer Datenzweig, keine neuen Rechte).
   Aufruf: node blocked-audit.mjs decide                      (Umgebung: ZEITPLAN, JOB_STARTED_AT, VERIFICATION; gibt true/false aus)
           node blocked-audit.mjs write --audit <audit.json> --out <blocked-by-operator.json> */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export const AUDIT_HOUR_UTC=3;
export const BLOCKED_FILE='blocked-by-operator.json';
export const BLOCKED_MAX_AGE_HOURS=36;

/* Ein Takt (zeitplan gesetzt, nicht Verifikation, nicht von Hand), dessen Job zwischen 03:00 und 03:59 UTC startet. Werktags ist das der Takt 03:10, am
   Wochenende 03:17 (Raster alle 3 h). Genau ein Takt am Tag. startedAt: Unix-Sekunden (JOB_STARTED_AT). */
export function isAuditTakt({zeitplan,startedAt,verification=false}={}){
 if(String(verification)==='true')return false;
 if(!String(zeitplan??'').trim())return false;
 const s=Number(startedAt);if(!Number.isFinite(s)||s<=0)return false;
 return new Date(s*1000).getUTCHours()===AUDIT_HOUR_UTC;
}

/* audit: Ausgabe von source_registry_audit.py. Rein; null, wenn die Zahl fehlt. */
export const COVERAGE_KEYS=['issuersWithAllowedSources','issuersWithBlockedSource','blockedIssuersWithOtherCurrentSource','blockedIssuersAllSourcesBlocked',
 'blockedIssuersWithoutCurrentSource','withoutCurrentSourceWithCik','withoutCurrentSourceCoveredBySecLane','withoutAnyCurrentCoverage'];
/* Abdeckung der Emittenten mit blockierter Quelle (Steuerung 30.11.2026): nur diese Zahlen, nichts anderes aus dem Audit. */
export function pickCoverage(c){
 if(!c||!COVERAGE_KEYS.every(k=>Number.isFinite(c[k])))return null;
 return Object.fromEntries([...COVERAGE_KEYS.map(k=>[k,c[k]]),['basis',typeof c.basis==='string'?c.basis.slice(0,160):null]]);
}
export function buildBlocked(audit,now=new Date()){
 const b=audit?.blockedByOperator;
 if(!b||!Number.isFinite(b.sources)||!Number.isFinite(b.activeApprovedSources)||!(b.activeApprovedSources>0))return null;
 const out={schema:1,asOf:now.toISOString(),sources:b.sources,activeApprovedSources:b.activeApprovedSources,
  share:Math.round(b.sources/b.activeApprovedSources*10000)/10000,basis:b.basis||'ROBOTS_TXT_HTTP_403_OR_401'};
 if(Number.isFinite(b.overdueSevenDays)&&b.overdueSevenDays>=0&&b.overdueSevenDays<=b.sources)out.overdueSevenDays=b.overdueSevenDays;
 // 28-Tage-Ruhe (ab dem 6. Fehlschlag in Folge, Steuerung 03.12.2026): getrennt ausgewiesen, nie aus der Blockzahl herausgerechnet
 if(Number.isFinite(b.longRestSources)&&b.longRestSources>=0&&b.longRestSources<=b.sources)out.longRestSources=b.longRestSources;
 const cov=pickCoverage(audit.issuerCoverage);if(cov)out.issuerCoverage=cov;
 return out;
}
/* Gueltig: Schema 1, Zahlen, nicht aelter als BLOCKED_MAX_AGE_HOURS, nicht aus der Zukunft. */
export function validBlocked(v,now=Date.now()){
 if(!v||v.schema!==1||!Number.isFinite(v.sources)||!Number.isFinite(v.activeApprovedSources)||!Number.isFinite(v.share))return false;
 const t=Date.parse(v.asOf);if(!Number.isFinite(t))return false;
 const age=now-t;return age>=-300000&&age<=BLOCKED_MAX_AGE_HOURS*3600000;
}

if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const args=process.argv.slice(2),arg=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:undefined;};
 if(args[0]==='decide'){
  console.log(String(isAuditTakt({zeitplan:process.env.ZEITPLAN,startedAt:process.env.JOB_STARTED_AT,verification:process.env.VERIFICATION})));
 }else if(args[0]==='write'){
  let audit=null;try{audit=JSON.parse(readFileSync(arg('--audit'),'utf8'));}catch{}
  const v=buildBlocked(audit);
  if(!v){console.log('::warning::Quellenregister-Audit ohne blockedByOperator, nicht erhoben');process.exit(1);}
  mkdirSync(dirname(arg('--out')),{recursive:true});writeFileSync(arg('--out'),JSON.stringify(v,null,1)+'\n');
  console.log(JSON.stringify(v));
 }else{console.error('Aufruf: decide | write --audit <datei> --out <datei>');process.exit(2);}
}
