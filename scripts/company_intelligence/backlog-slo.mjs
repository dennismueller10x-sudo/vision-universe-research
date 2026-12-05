/* Refresh-SLO bei Vollumfang (PER_ISSUER_ELIGIBILITY): Rueckstandsquote statt Vollstaendigkeits-Stempel.
   Entscheidung Steuerung 20.11.2026 (b): Bei ~5.000 Quellen und 240 Anfragen je Lauf wird ein Lauf nie
   "vollstaendig" (REQUEST_BUDGET_EXHAUSTED), `lastSuccessfulRefresh` bleibt stehen und der SLO ist
   nach 12 h dauerhaft CRITICAL. Jetzt zaehlt: Anteil der Quellen, die mehr als 7 Tage ueberfaellig sind
   (dueOverSevenDays / eligibleSources) aus dem juengsten Produktions-Gesundheitsartefakt, UND die Lane-Stempel
   (News, SEC) bleiben frisch (8 h / 12 h, wie freshness()). Ergaenzt den Stempel, ersetzt ihn nur bei Vollumfang.
   Nicht lesbar oder kein Vollumfang -> Urteil bleibt unveraendert (streng). Nur Lesen, keine Quellen, keine Daten. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {freshness} from './refresh-approval.mjs';
import {validBlocked,BLOCKED_FILE} from './blocked-audit.mjs';
export const BACKLOG_LIMITS=Object.freeze({healthy:0.10,warning:0.25});
export const ARTIFACT_PREFIX='company-intelligence-refresh-health-';
const RANK={HEALTHY:0,WARNING:1,CRITICAL:2},worst=(...v)=>v.reduce((a,b)=>RANK[b]>RANK[a]?b:a,'HEALTHY');
export function backlogSLO(ratio){
 if(!Number.isFinite(ratio))return 'CRITICAL';
 return ratio<=BACKLOG_LIMITS.healthy?'HEALTHY':ratio<=BACKLOG_LIMITS.warning?'WARNING':'CRITICAL';
}
/* Laufzeit-Fruehwarnung (Steuerung 25.11.2026): Der Python-Refresh hat in refresh-run.mjs (Belegdatei, gesperrt) einen festen Prozess-Timeout von 1200 s;
   die Voll-Laeufe enden bei Median 1140 s, Maximum 1158 s (Abstand 42 s). Ueber 1180 s: WARNING im Health-Lauf, kein Abbruch, kein CRITICAL. */
export const RUNTIME_WARN_SECONDS=1180,PROCESS_TIMEOUT_SECONDS=1200;
export function runtimeSLO(seconds){return Number.isFinite(seconds)?(seconds>RUNTIME_WARN_SECONDS?'WARNING':'HEALTHY'):null;}
/* "Blockiert vom Betreiber" (Steuerung 28.11.2026): Quellen, deren robots.txt der Betreiber mit HTTP 403/401 abweist (WAF/CDN).
   Sie bleiben im Rueckstand, werden aber nicht still herausgerechnet: eigene Zahl mit Anteil an den aktiven Quellen, und ein eigener
   Alarm (WARNING, nie CRITICAL), wenn der Anteil ueber 15 % steigt. Quelle: sourceRegistryAudit.blockedByOperator (source_registry_audit.py). */
export const BLOCKED_SHARE_WARN=0.15;
export function blockedSLO(share){return Number.isFinite(share)?(share>BLOCKED_SHARE_WARN?'WARNING':'HEALTHY'):null;}
/* Robots-Sperren je Lauf (Steuerung 28.11.2026, Korrektur zu #2488): Der Audit (sourceRegistryAudit) laeuft nur in Verifikationslaeufen; die Produktions-Takte
   tragen kein blockedByOperator. Aus den vorhandenen Feldern: Anteil der in DIESEM Lauf geprueften Quellen, die an robots.txt scheiterten
   (sourceOutcomes.ROBOTS_TEMPORARY_FAILURE im Verhaeltnis zu sourcesChecked). Das ist NICHT der Anteil der aktiven Quellen. */
export function robotsRun(r){
 const o=r?.sourceOutcomes,checked=r?.sourcesChecked;
 if(!o||typeof o!=='object'||!Number.isFinite(checked)||checked<=0)return null;
 const failed=o.ROBOTS_TEMPORARY_FAILURE??0; // fehlt der Schluessel, gab es in diesem Lauf keine
 if(!Number.isFinite(failed))return null;
 return {failed,checked,share:failed/checked,basis:'ROBOTS_TEMPORARY_FAILURE_OF_CHECKED_SOURCES_IN_RUN'};
}
export const isFullScope=r=>r?.scope==='PER_ISSUER_ELIGIBILITY'||r?.cohortIssuers>45;
export function backlogRatio(r){
 const over=r?.scheduler?.dueOverSevenDays,total=r?.eligibleSources;
 return Number.isFinite(over)&&Number.isFinite(total)&&total>0?over/total:NaN;
}
/* verdict: Ausgabe von evaluateHealth. report: juengstes Produktions-health.json. Rein, ohne IO. */
/* "Gesund" misst den abrufbaren Teil (Steuerung 01.12.2026): Quellen, die der Betreiber per robots.txt sperrt (403/401), koennen nie abgerufen werden und
   duerfen den Rueckstand-Alarm nicht dauerhaft hochhalten. Aus dem Tageswert (blocked-by-operator.json, Feld overdueSevenDays = blockierte Quellen, die
   laenger als 7 Tage faellig sind) wird der abrufbare Rueckstand gerechnet: (dueOverSevenDays - overdueSevenDays) / (eligibleSources - blockierte Quellen).
   Nichts wird versteckt: die rohe Quote bleibt als backlogRatioRaw im Urteil, der blockierte Anteil steht daneben (blockedByOperator, Alarm ueber 15 %).
   Ohne gueltigen Tageswert oder ohne das Feld gilt die rohe Quote wie bisher (streng). */
export function availableBacklog(report,blocked,now=Date.now()){
 const over=report?.scheduler?.dueOverSevenDays,total=report?.eligibleSources;
 if(!validBlocked(blocked,now)||!Number.isFinite(blocked.overdueSevenDays)||!Number.isFinite(over)||!Number.isFinite(total))return null;
 const availOver=Math.max(0,over-blocked.overdueSevenDays),availTotal=total-blocked.sources;
 if(!(availTotal>0))return null;
 return {over:availOver,total:availTotal,ratio:availOver/availTotal,blockedOver:blocked.overdueSevenDays,blockedSources:blocked.sources,asOf:blocked.asOf};
}
export function applyBacklog(verdict,report,now=Date.now(),blocked=null){
 if(!verdict||!report||!isFullScope(report)||report.verification===true||!report.scheduler)return verdict;
 const raw=backlogRatio(report),avail=availableBacklog(report,blocked,now),ratio=avail?avail.ratio:raw,h=report.health||{};
 const news=freshness(h.lastSuccessfulNewsRefresh,now),sec=freshness(h.lastSuccessfulSecRefresh,now),backlog=backlogSLO(ratio);
 const reportAge=freshness(report.asOf,now);
 const refreshSLO=worst(backlog,news,sec,reportAge);
 const out={...verdict,refreshBasis:'BACKLOG_RATIO_FULL_SCOPE',stampRefreshSLO:verdict.refreshSLO,
  backlogRatio:Number.isFinite(ratio)?Math.round(ratio*1000)/1000:null,backlogSLO:backlog,
  backlogBasis:avail?'AVAILABLE_SOURCES_EXCL_BLOCKED_BY_OPERATOR':'ALL_ELIGIBLE_SOURCES',backlogRatioRaw:Number.isFinite(raw)?Math.round(raw*1000)/1000:null,
  ...(avail?{dueOverSevenDaysAvailable:avail.over,eligibleSourcesAvailable:avail.total,dueOverSevenDaysBlocked:avail.blockedOver}:{}),
  dueOverSevenDays:report.scheduler.dueOverSevenDays??null,eligibleSources:report.eligibleSources??null,
  newsLaneSLO:news,secLaneSLO:sec,reportAsOf:report.asOf||null,refreshSLO};
 const all=[refreshSLO,out.buildSLO,out.publicationSLO];
 const rt=runtimeSLO(report.runtimeSeconds);
 if(rt){out.pythonRuntimeSeconds=report.runtimeSeconds;out.runtimeSLO=rt;if(rt==='WARNING')all.push('WARNING');}
 const rr=robotsRun(report);if(rr)out.robotsRun=rr;
 const bo=report.sourceRegistryAudit?.blockedByOperator,bs=blockedSLO(bo?.share);
 if(bs){out.blockedByOperator={sources:bo.sources,activeApprovedSources:bo.activeApprovedSources,share:bo.share,basis:bo.basis||null};out.blockedByOperatorSLO=bs;if(bs==='WARNING')all.push('WARNING');}
 out.status=all.includes('CRITICAL')?'CRITICAL':all.includes('WARNING')?'WARNING':out.publicationSLO==='OFF'?'OFF':'HEALTHY';
 out.exitCode=out.status==='CRITICAL'?1:0;
 return out;
}
/* Ohne lesbaren Vollumfang-Bericht (Steuerung 05.12.2026): Das strenge Stempel-Urteil (lastSuccessfulGoodRefresh, seit 23.11. im Vollumfang bewusst nicht mehr gesetzt)
   ist dann ein Dauer-Fehlalarm. Stattdessen gilt: war der letzte Vollumfang-Takt erfolgreich (Consumer-Build jung, hoechstens MISSING_REPORT_MAX_BUILD_HOURS, Produktion
   VERIFIED, Build und Publication nicht CRITICAL), meldet das SLO WARNING "Audit-Bericht fehlt" statt CRITICAL. Ist der Takt aelter als die Frische-Grenze oder die Produktion nicht
   verifiziert, bleibt das strenge Urteil. Nichts wird versteckt: refreshBasis=AUDIT_REPORT_MISSING, stampRefreshSLO traegt das strenge Urteil. Rein, ohne IO. */
export const MISSING_REPORT_MAX_BUILD_HOURS=12;
export function applyMissingReport(verdict){
 if(!verdict||verdict.refreshBasis==='BACKLOG_RATIO_FULL_SCOPE'||verdict.refreshSLO!=='CRITICAL')return verdict;
 const age=verdict.consumerBuildAgeHours;
 if(!Number.isFinite(age)||age<0||age>MISSING_REPORT_MAX_BUILD_HOURS)return verdict;
 if(verdict.productionState!=='VERIFIED'||verdict.buildSLO==='CRITICAL'||verdict.publicationSLO==='CRITICAL')return verdict;
 const out={...verdict,refreshBasis:'AUDIT_REPORT_MISSING',stampRefreshSLO:verdict.refreshSLO,refreshSLO:'WARNING'};
 const all=[out.refreshSLO,out.buildSLO,out.publicationSLO,out.freezeSLO].filter(Boolean);
 out.status=all.includes('CRITICAL')?'CRITICAL':'WARNING';
 out.exitCode=out.status==='CRITICAL'?1:0;
 return out;
}
/* Tageswert "vom Betreiber blockiert" (Steuerung 29.11.2026): der Takt 03 UTC legt blocked-by-operator.json ins Gesundheitsartefakt (blocked-audit.mjs).
   Gilt, wenn gueltig und hoechstens 36 h alt; sonst "nicht erhoben" (kein Fehler, der Takt bleibt gruen). Ein Audit im selben Bericht (Verifikation)
   hat Vorrang und wird nicht ueberschrieben. Hebt den Gesamtstatus nur von HEALTHY auf WARNING (Anteil ueber 15 %), nie auf CRITICAL. Rein, ohne IO. */
export function applyBlocked(verdict,blocked,now=Date.now()){
 if(!verdict||verdict.refreshBasis!=='BACKLOG_RATIO_FULL_SCOPE'||verdict.blockedByOperator)return verdict;
 if(!validBlocked(blocked,now))return {...verdict,blockedByOperatorState:'NOT_MEASURED'};
 const bs=blockedSLO(blocked.share);
 const out={...verdict,blockedByOperator:{sources:blocked.sources,activeApprovedSources:blocked.activeApprovedSources,share:blocked.share,basis:blocked.basis||null,...(Number.isFinite(blocked.overdueSevenDays)?{overdueSevenDays:blocked.overdueSevenDays}:{}),...(Number.isFinite(blocked.longRestSources)?{longRestSources:blocked.longRestSources}:{})},
  blockedByOperatorAsOf:blocked.asOf,blockedByOperatorState:'MEASURED',blockedByOperatorSLO:bs};
 if(bs==='WARNING'&&out.status==='HEALTHY')out.status='WARNING';
 return out;
}
/* Aufgeschobene Auslieferung (Steuerung 03.12.2026, DELIVERY_DEFERRED): Im Boersenfenster (Mo-Fr 13:30-21:30 UTC) wartet die Auslieferung einer profile-source-Generation
   bis zum Sammelrelease 21:30 (Weiche in pages-release.yml, Marker company-intelligence/release-marker.json mit reason profile-source). Bis dahin ist GOOD != ausgeliefert
   (productionState MISMATCH), und publicationSLO stand auf CRITICAL (Health 20:57 am 02.12.). Das ist beabsichtigt und wird WARNING, aber nur wenn ALLE gelten:
   (1) der Marker ist nachweisbar: schema 1, reason profile-source, `at` im Boersenfenster, zeitlich beim Bau der GOOD-Generation (-10 min bis +90 min um lastSuccessfulConsumerBuild);
   (2) GOOD ist juenger als 6 h (consumerBuildAgeHours); (3) jetzt ist spaetestens 23:30 UTC des Markertags (danach wieder CRITICAL, auch wenn GOOD juenger als 6 h ist).
   Ein Mismatch ohne Marker, mit anderem Grund oder mit anderer Fehlerursache bleibt CRITICAL. Rein, ohne IO; veraendert nur publicationSLO und den daraus folgenden Status. */
export const DEFER_MAX_GOOD_AGE_HOURS=6,DEFER_DEADLINE_MINUTES=23*60+30;
const minutesOfDay=t=>{const d=new Date(t);return d.getUTCHours()*60+d.getUTCMinutes();};
export function inExchangeWindow(t){const d=new Date(t);if(!Number.isFinite(d.getTime()))return false;const day=d.getUTCDay(),m=minutesOfDay(t);return day>=1&&day<=5&&m>=13*60+30&&m<21*60+30;}
export function deferralDeadline(markerAt){const d=new Date(markerAt);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),23,30);}
export function deliveryDeferral(verdict,marker,now=Date.now()){
 if(!verdict||verdict.productionState!=='MISMATCH'||verdict.productionReason!=='DELIVERY_GENERATION_OR_SCOPE_MISMATCH'||verdict.publicationSLO!=='CRITICAL')return null;
 if(!marker||marker.schema!==1||marker.reason!=='profile-source')return null;
 const at=Date.parse(marker.at),build=Date.parse(verdict.lastSuccessfulConsumerBuild),age=verdict.consumerBuildAgeHours;
 if(!Number.isFinite(at)||!Number.isFinite(build)||!Number.isFinite(age)||age>DEFER_MAX_GOOD_AGE_HOURS||!inExchangeWindow(at))return null;
 if(at<build-10*60e3||at>build+90*60e3||now<at)return null;
 const deadline=deferralDeadline(at);
 if(now>deadline)return null;
 return {state:'DELIVERY_DEFERRED',basis:'PROFILE_SOURCE_MARKER',markerAt:new Date(at).toISOString(),markerRunId:typeof marker.runId==='string'?marker.runId.slice(0,24):null,deadline:new Date(deadline).toISOString(),goodAgeHours:age};
}
const SLO_KEYS=['refreshSLO','buildSLO','publicationSLO','freezeSLO','runtimeSLO','blockedByOperatorSLO'];
export function applyDeferral(verdict,marker,now=Date.now()){
 const d=deliveryDeferral(verdict,marker,now);
 if(!d)return verdict;
 const out={...verdict,publicationSLO:'WARNING',deliveryDeferred:d};
 // Gesamturteil nur senken, wenn keine andere Komponente CRITICAL ist (sonst bleibt es, wie es ist)
 if(verdict.status==='CRITICAL'&&!SLO_KEYS.some(k=>k!=='publicationSLO'&&verdict[k]==='CRITICAL')){out.status='WARNING';out.exitCode=0;}
 return out;
}
/* Takt-Lauf selbst (Steuerung 03.12.2026, enge Regel): Ein Health-Lauf im Raster :57 kann in den Pages-Schritt eines Takts fallen (12:57 am 02.12.: GOOD 12:48, Pages-Deploy ~13:10).
   Das ist ein kurzer, beabsichtigter Mismatch und WARNING, aber nur solange der Takt-Lauf selbst noch laeuft (Lauf auf main, seit hoechstens 3 h, GOOD wurde in diesem Lauf gebaut)
   ODER sein Marker (reason refresh) juenger als 45 min ist und zur GOOD-Generation gehoert (-10 min bis +90 min um den Bau); GOOD hoechstens 2,5 h alt. Danach CRITICAL.
   Ohne Lauf und ohne Marker bleibt es CRITICAL. runs: laufende Laeufe von company-intelligence-refresh.yml auf main [{created_at,status}]. */
export const TAKT_MARKER_MAX_MINUTES=45,TAKT_RUN_MAX_HOURS=3,TAKT_MAX_GOOD_AGE_HOURS=2.5;
export function taktDeferral(verdict,marker,runs,now=Date.now()){
 if(!verdict||verdict.productionState!=='MISMATCH'||verdict.productionReason!=='DELIVERY_GENERATION_OR_SCOPE_MISMATCH'||verdict.publicationSLO!=='CRITICAL')return null;
 const build=Date.parse(verdict.lastSuccessfulConsumerBuild),age=verdict.consumerBuildAgeHours;
 if(!Number.isFinite(build)||!Number.isFinite(age)||age>TAKT_MAX_GOOD_AGE_HOURS)return null;
 const at=Date.parse(marker?.at);
 if(marker?.schema===1&&marker.reason==='refresh'&&Number.isFinite(at)&&at>=build-10*60e3&&at<=build+90*60e3&&now>=at&&now-at<TAKT_MARKER_MAX_MINUTES*60e3)
  return {state:'DELIVERY_DEFERRED',basis:'TAKT_MARKER',markerAt:new Date(at).toISOString(),deadline:new Date(at+TAKT_MARKER_MAX_MINUTES*60e3).toISOString(),goodAgeHours:age};
 for(const r of Array.isArray(runs)?runs:[]){
  const started=Date.parse(r?.created_at);
  if(r?.status==='in_progress'&&Number.isFinite(started)&&started<=now&&now-started<=TAKT_RUN_MAX_HOURS*3600e3&&build>=started-5*60e3)
   return {state:'DELIVERY_DEFERRED',basis:'TAKT_RUN_IN_PROGRESS',markerAt:null,deadline:new Date(started+TAKT_RUN_MAX_HOURS*3600e3).toISOString(),goodAgeHours:age};
 }
 return null;
}
export function applyTaktDeferral(verdict,marker,runs,now=Date.now()){
 const d=taktDeferral(verdict,marker,runs,now);
 if(!d)return verdict;
 const out={...verdict,publicationSLO:'WARNING',deliveryDeferred:d};
 if(verdict.status==='CRITICAL'&&!SLO_KEYS.some(k=>k!=='publicationSLO'&&verdict[k]==='CRITICAL')){out.status='WARNING';out.exitCode=0;}
 return out;
}
export function listRunningTakts(repo,ghApi=gh){
 try{return (JSON.parse(Buffer.from(ghApi(`repos/${repo}/actions/workflows/${REFRESH_WORKFLOW}/runs?branch=main&status=in_progress&per_page=5`)).toString('utf8')).workflow_runs||[]).map(r=>({created_at:r.created_at,status:r.status}));}catch{return [];}
}
export function readMarker(repo,ghApi=gh){
 try{const r=JSON.parse(Buffer.from(ghApi(`repos/${repo}/contents/company-intelligence/release-marker.json?ref=main`)).toString('utf8'));
  return JSON.parse(Buffer.from(String(r.content||''),'base64').toString('utf8'));}catch{return null;}
}
/* Juengster gueltiger Tageswert aus den Produktionsartefakten (wie pickReport: nur main, nur eigene Herkunft, nicht abgelaufen). read(a)->Wert|null */
export function pickBlocked(artifacts,read,now=Date.now()){
 const list=(artifacts||[]).filter(a=>a&&!a.expired&&fromMain(a)&&String(a.name).startsWith(ARTIFACT_PREFIX)).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 for(const a of list.slice(0,30)){let v=null;try{v=read(a);}catch{}if(validBlocked(v,now))return v;}
 return null;
}
/* Herkunft (Befund BB 24.11.2026): `actions/artifacts` listet Artefakte aller Laeufe, auch von Pull-Requests. Nur Artefakte eines Laufs auf main aus dem
   EIGENEN Repository zaehlen (workflow_run.head_branch == main und head_repository_id == repository_id, wie bei der Basis des Schnellwegs, #2370).
   Fehlt die Herkunftsangabe oder ist sie unvollstaendig, gilt das Artefakt nicht (fail-closed). */
export const fromMain=a=>{const w=a?.workflow_run;return !!w&&w.head_branch==='main'&&w.head_repository_id!=null&&w.repository_id!=null&&w.head_repository_id===w.repository_id;};
/* Juengstes Produktionsartefakt (nicht Verifikation) mit Scheduler-Daten waehlen. artifacts: [{name,created_at,expired,workflow_run:{head_branch,head_repository_id,repository_id}}], read(a)->report|null */
export function pickReport(artifacts,read){
 const list=(artifacts||[]).filter(a=>a&&!a.expired&&fromMain(a)&&String(a.name).startsWith(ARTIFACT_PREFIX)).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 for(const a of list.slice(0,8)){let r=null;try{r=read(a);}catch{}if(r&&r.verification===false&&r.scheduler)return r;}
 return null;
}
const gh=p=>execFileSync('gh',['api',p],{encoding:'buffer',maxBuffer:64*1024*1024});
/* Gesundheitsartefakte NUR ueber die Laeufe von company-intelligence-refresh.yml auf main (Befund 24.11.2026): `actions/artifacts?per_page=100`
   liefert repoweit nur die juengsten 100 Artefakte aller Laeufe; bei dem Aufkommen anderer Laeufe lag der Bericht des letzten Vollumfang-Laufs
   schnell dahinter und das Rueckstandsurteil fiel auf die Stempelbasis zurueck (Health 20:57 und 00:57 'kein Vollumfang-Bericht lesbar').
   Jetzt: die letzten 20 Laeufe des Refresh-Workflows auf main, je Lauf dessen Artefakte (sie tragen workflow_run fuer fromMain). Ein Lauf, dessen
   Artefaktliste nicht lesbar ist, wird uebersprungen (nie ein Abbruch des Health-Laufs). gh ist einspeisbar (Test). */
export const REFRESH_WORKFLOW='company-intelligence-refresh.yml';
export function listRefreshArtifacts(repo,ghApi=gh){
 const runs=JSON.parse(Buffer.from(ghApi(`repos/${repo}/actions/workflows/${REFRESH_WORKFLOW}/runs?branch=main&per_page=20`)).toString('utf8')).workflow_runs||[];
 return runs.flatMap(r=>{try{return JSON.parse(Buffer.from(ghApi(`repos/${repo}/actions/runs/${r.id}/artifacts?per_page=30`)).toString('utf8')).artifacts||[];}catch{return [];}});
}
/* Die Artefaktwurzel hing am 05.12.2026 kurzzeitig an ci-refresh/ (ein Pfad ausserhalb des Verzeichnisses verschob die gemeinsame Wurzel, #2630): beide Lagen lesen. */
export function unzipFirst(file,names,maxBuffer){
 let last=null;
 for(const name of names){
  try{const out=execFileSync('unzip',['-p',file,name],{encoding:'utf8',maxBuffer,stdio:['ignore','pipe','ignore']});if(out&&out.trim())return out;}catch(error){last=error;}
 }
 throw last||Error('ARTIFACT_FILE_NOT_FOUND');
}
function readFromGitHub(repo){
 return {
  list:()=>listRefreshArtifacts(repo),
  read:a=>{const zip=gh(`repos/${repo}/actions/artifacts/${a.id}/zip`);
   const dir=mkdtempSync(join(tmpdir(),'ci-backlog-'));
   try{const f=join(dir,'a.zip');writeFileSync(f,zip);return JSON.parse(unzipFirst(f,['health.json','ci-refresh/health.json'],64*1024*1024));}
   finally{rmSync(dir,{recursive:true,force:true});}},
  readBlocked:a=>{const zip=gh(`repos/${repo}/actions/artifacts/${a.id}/zip`);
   const dir=mkdtempSync(join(tmpdir(),'ci-blocked-'));
   try{const f=join(dir,'a.zip');writeFileSync(f,zip);return JSON.parse(unzipFirst(f,[BLOCKED_FILE,'ci-refresh/'+BLOCKED_FILE],1024*1024));}
   finally{rmSync(dir,{recursive:true,force:true});}}
 };
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1],file=arg('--verdict');
 let verdict;try{verdict=JSON.parse(readFileSync(file,'utf8'));}catch{process.exit(Number(process.env.PRIOR_RC||2));}
 let final=verdict;
 try{
  const io=readFromGitHub(process.env.GITHUB_REPOSITORY);
  const report=pickReport(io.list(),io.read);
  let blocked=null;try{blocked=pickBlocked(io.list(),io.readBlocked);}catch{} // Tageswert; ein Fehler hier darf das Urteil nie kippen
  final=applyBacklog(verdict,report,Date.now(),blocked);
  if(final===verdict){
   final=applyMissingReport(verdict);
   console.log(final===verdict?'::notice::Refresh-SLO: Stempel gilt (kein Vollumfang-Bericht lesbar, letzter Takt nicht jung genug oder Produktion nicht verifiziert)':'::warning::Refresh-SLO: Audit-Bericht fehlt (kein Vollumfang-Bericht lesbar); letzter Takt jung und Produktion verifiziert, daher WARNING statt CRITICAL');
  }
  else{
   final=applyBlocked(final,blocked);
   if(final.blockedByOperatorState==='NOT_MEASURED')console.log('::notice::Company Intelligence: blockedByOperator nicht erhoben (kein gueltiger Tageswert aus dem Takt 03 UTC, hoechstens 36 h alt)');
  }
 }catch(e){console.log('::warning::Rueckstandsquote nicht lesbar, Stempel-Urteil bleibt: '+String(e?.message||e).slice(0,120));}
 // Aufgeschobene Auslieferung: unabhaengig vom Rueckstandsurteil; ein Fehler beim Lesen des Markers laesst das strenge Urteil stehen.
 try{
  const marker=readMarker(process.env.GITHUB_REPOSITORY);
  let deferred=applyDeferral(final,marker);
  if(deferred===final)deferred=applyTaktDeferral(final,marker,deferred===final&&final.productionState==='MISMATCH'?listRunningTakts(process.env.GITHUB_REPOSITORY):[]);
  if(deferred!==final){final=deferred;console.log(`::notice::Company Intelligence: Auslieferung aufgeschoben (DELIVERY_DEFERRED) bis zum Sammelrelease, Marker ${final.deliveryDeferred.markerAt}, spaetestens ${final.deliveryDeferred.deadline}`);}
 }catch{}
 writeFileSync(file,JSON.stringify(final,null,2)+'\n');console.log(JSON.stringify(final));
 if(final.runtimeSLO==='WARNING')console.log(`::warning::Company Intelligence Python-Laufzeit ${final.pythonRuntimeSeconds} s (Warnung ab ${RUNTIME_WARN_SECONDS} s, fester Prozess-Timeout ${PROCESS_TIMEOUT_SECONDS} s in refresh-run.mjs)`);
 if(final.blockedByOperatorSLO==='WARNING')console.log(`::warning::Company Intelligence: ${final.blockedByOperator.sources} von ${final.blockedByOperator.activeApprovedSources} aktiven Quellen (${Math.round(final.blockedByOperator.share*1000)/10} %) sind vom Betreiber blockiert (robots.txt HTTP 403/401), Alarm ab ${BLOCKED_SHARE_WARN*100} %`);
 if(final.status==='CRITICAL')console.log(`::error::Company Intelligence SLO CRITICAL (refresh ${final.refreshSLO}${final.backlogRatio!==undefined?' backlog '+final.backlogRatio:''}, build ${final.buildSLO}, publication ${final.publicationSLO}, production ${final.productionState})`);
 process.exitCode=final.exitCode;
}
