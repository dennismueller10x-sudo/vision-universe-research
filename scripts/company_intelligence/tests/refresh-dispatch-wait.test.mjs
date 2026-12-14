/* Auslieferung des Refresh ueber die Pages-Pipeline (refresh-dispatch-wait.mjs) und Workflow-Vertrag.
 * Kein Netz, kein gh, kein Workflow-Lauf: Uhr, gh-Schicht und Auslieferungs-Abfrage sind eingespeist.
 * Hintergrund: 15.10.2026 20:14-20:18Z - verdraengter Dispatch (Lauf 38798312279 cancelled) und 15-min-Frist fuehrten zu
 * PRODUCTION_PUBLICATION_SLO_FAILED, Rollback und Abschaltung bei guten Daten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as real from '../refresh-dispatch-wait.mjs';
import {LIMITS as VERIFY} from '../refresh-live-verify.mjs';
import {loadYamlFile} from './helpers/workflow-yaml.mjs';

const MIN=60000,T0=1_700_000_000_000,EXPECTED='gen-new';
const here=p=>fileURLToPath(new URL(p,import.meta.url));

/* Lauf-Plan: [[ab_Minuten_nach_Dispatch,status,conclusion],...]; der letzte erreichte Eintrag gilt. */
const runPlan=(...steps)=>steps.map(([m,s,c=''])=>[m*MIN,s,c]);

/**
 * Simulation: virtuelle Uhr (sleep spielt sie vor), gh-Schicht, Auslieferung.
 *  plans: je Dispatch (n-ter) der Plan des entstehenden Laufs oder null (Lauf erscheint nie)
 *  deliveredAtMin: Minute ab T0, ab der die Generation ausgeliefert ist (null = nie)
 */
function sim(mod,{plans,deliveredAtMin=null,deliveredAfterCalls=null,otherAtMin=null,jobStartMin=-55,limits,dispatchFails=0,extraKnown=[],jobs=null}){
 let t=T0,genCalls=0;const log={dispatch:[],cancel:[],list:0},runs=[...extraKnown];
 const gh={
  dispatch:async()=>{
   const n=log.dispatch.length;log.dispatch.push(t);
   if(n<dispatchFails)throw Error('gh dispatch failed');
   const plan=plans[n-dispatchFails]??null;
   if(plan)runs.push({databaseId:1000+n,createdAt:new Date(t+2000).toISOString(),dispatchedAt:t,plan});
  },
  listRuns:async()=>{log.list++;return runs.map(r=>{
   if(!r.plan)return r;if(t-r.dispatchedAt<(r.plan.hiddenMin||0)*MIN)return null;let cur=r.plan[0];for(const s of r.plan)if(t-r.dispatchedAt>=s[0])cur=s;
   
   return {databaseId:r.databaseId,createdAt:r.createdAt,status:cur[1],conclusion:cur[2]};
  }).filter(Boolean);},
  cancel:async id=>{log.cancel.push(id);},
  // jobs: optional (n-ter eigener Lauf -> Jobliste oder Funktion, die wirft); ohne jobs fehlt die Methode wie bisher
  ...(jobs?{jobs:async id=>{log.jobs=(log.jobs||0)+1;const n=Number(id)-1000-dispatchFails,v=jobs[n];if(typeof v==='function')return v();return v??[];}}:{})
 };
 const deadlines=mod.planDeadlines({jobStartMs:T0+jobStartMin*MIN,nowMs:T0,limits:limits||mod.LIMITS});
 const run=()=>mod.waitForDelivery({expected:EXPECTED,gh,generation:async()=>{genCalls++;return (deliveredAfterCalls!==null?genCalls>deliveredAfterCalls:deliveredAtMin!==null&&t>=T0+deliveredAtMin*MIN)?EXPECTED:otherAtMin!==null&&t>=T0+otherAtMin*MIN?'gen-other':'gen-old';},
  now:()=>t,sleep:async ms=>{t+=ms;},limits:limits||mod.LIMITS,deadlines});
 return {run,log,deadlines,clock:()=>t};
}

/* Kernszenarien; laufen gegen das echte Modul UND gegen Mutanten (siehe Mutationstests). */
const scenarios={
 async cancelledThenRedispatchDelivers(mod){
  const s=sim(mod,{plans:[runPlan([0,'completed','cancelled']),runPlan([0,'queued'],[2,'in_progress'],[6,'completed','success'])],deliveredAtMin:7});
  const r=await s.run();
  assert.equal(r.served,true);assert.equal(r.reason,'DELIVERED');assert.equal(r.dispatches,2);assert.equal(s.log.dispatch.length,2);assert.deepEqual(s.log.cancel,[]);
 },
 async redispatchCapAtTwo(mod){
  const c=runPlan([0,'completed','cancelled']);
  // Limit erreicht, Generation kommt spaeter (durch einen anderen Pages-Lauf): Erfolg ohne weiteren Dispatch, kein Rollback
  const late=sim(mod,{plans:[c,c,c,c,c],deliveredAtMin:30});const rl=await late.run();
  assert.equal(rl.served,true);assert.equal(rl.reason,'DELIVERED');assert.equal(late.log.dispatch.length,3,'1 Dispatch + hoechstens 2 Wiederholungen');
  // Limit erreicht und nie ausgeliefert: Ende erst NACH der Wartefrist, ohne weiteren Dispatch
  const never=sim(mod,{plans:[c,c,c,c,c]});const r=await never.run();
  assert.equal(r.served,false);assert.equal(r.reason,'PRODUCTION_PUBLICATION_SLO_FAILED');assert.equal(r.capped,true);assert.equal(never.log.dispatch.length,3);
  assert.ok(never.clock()>=never.deadlines.waitDeadlineMs,'nicht vor Fristende aufgeben');
 },
 async realFailureStopsImmediately(mod){
  for(const conclusion of ['failure','timed_out','startup_failure']){
   const s=sim(mod,{plans:[runPlan([0,'queued'],[1,'in_progress'],[3,'completed',conclusion])]});const r=await s.run();
   assert.equal(r.served,false,conclusion);assert.equal(r.reason,'PAGES_RUN_FAILED',conclusion);assert.equal(s.log.dispatch.length,1,'keine Wiederholung bei echtem Fehler');
   assert.ok(s.clock()-T0<10*MIN,'sofort, nicht erst nach der Frist');
  }
 },
 async neverAppearedIsRedispatchedThenCapped(mod){
  const s=sim(mod,{plans:[null,null,null,null]});const r=await s.run();
  assert.equal(r.reason,'PRODUCTION_PUBLICATION_SLO_FAILED');assert.equal(r.lastReason,'RUN_NEVER_APPEARED');assert.equal(s.log.dispatch.length,3);
  assert.ok(s.log.dispatch[1]-s.log.dispatch[0]>=mod.LIMITS.appearMs,'erst nach der Erscheinungsfrist');
 },
 async noRedispatchWhenAlreadyDelivered(mod){
  // eigener Lauf cancelled, aber die Generation kam durch einen anderen Pages-Lauf bereits an
  const s=sim(mod,{plans:[runPlan([0,'completed','cancelled'])],deliveredAtMin:0});const r=await s.run();
  assert.equal(r.served,true);assert.equal(s.log.dispatch.length,1);
  // Auslieferung erscheint genau zwischen Schleifenpruefung und Re-Dispatch-Entscheidung: unmittelbar davor wird erneut geprueft
  // Aufruf 1 = baseline vor dem Dispatch, Aufruf 2 = Schleifenpruefung, ab Aufruf 3 ausgeliefert
  const race=sim(mod,{plans:[runPlan([0,'completed','cancelled'])],deliveredAfterCalls:2});const rr=await race.run();
  assert.equal(rr.served,true);assert.equal(race.log.dispatch.length,1,'kein Re-Dispatch, wenn die Generation inzwischen ausgeliefert ist');
 },
 async longSerialQueueStillFits(mod){
  // 7 serielle Pages-Laeufe zu 6 min vor dem eigenen: eigener Lauf startet nach 42 min, Auslieferung nach 47 min (> alte 15-min-Frist)
  const s=sim(mod,{plans:[runPlan([0,'queued'],[42,'in_progress'],[47,'completed','success'])],deliveredAtMin:47.5});const r=await s.run();
  assert.equal(r.served,true);assert.equal(s.log.dispatch.length,1,'wartender Lauf wird nicht grundlos neu dispatcht');
 },
 async pendingRunAtDeadlineIsCancelledThenSloFails(mod){
  // Live steht unveraendert die bisherige Generation (Refresh 45065568049, 22.11.2026): keine Regression, kein Rollback (Exit 4)
  const s=sim(mod,{plans:[runPlan([0,'queued'])]});const r=await s.run();
  assert.equal(r.served,false);assert.equal(r.reason,'NOT_DELIVERED_PRODUCTION_UNCHANGED');assert.equal(r.unchanged,true);assert.equal(r.ownRun,'PENDING_ONLY');
  assert.deepEqual(s.log.cancel,[1000],'noch nicht gestarteter eigener Lauf wird weiter abgebrochen');
  assert.ok(s.clock()>=s.deadlines.waitDeadlineMs,'nie vor Fristende');
  // Live steht weder die neue noch die bisherige Generation: unklarer Zustand, wie bisher Fehler (Rollback im Workflow)
  const o=sim(mod,{plans:[runPlan([0,'queued'])],otherAtMin:5});const ro=await o.run();
  assert.equal(ro.reason,'PRODUCTION_PUBLICATION_SLO_FAILED');assert.equal(ro.unchanged,undefined);assert.deepEqual(o.log.cancel,[1000]);
 },
 async runningRunGetsGraceAndIsNeverCancelled(mod){
  // jobStart = T0-100 min -> Wartefrist T0+5, harte Frist T0+25 (Live-QA-Frist T0+30; Job 140 min, Live-QA-Budget 25 min seit 14.12.2026)
  const late=sim(mod,{plans:[runPlan([0,'queued'],[3,'in_progress'],[26,'completed','success'])],deliveredAtMin:26.5,jobStartMin:-100});
  const r=await late.run();
  assert.equal(r.served,false);assert.equal(r.reason,'RUN_STILL_ACTIVE_AT_HARD_DEADLINE');assert.deepEqual(late.log.cancel,[],'laufender Lauf wird nie abgebrochen');
  const grace=sim(mod,{plans:[runPlan([0,'queued'],[3,'in_progress'],[8,'completed','success'])],deliveredAtMin:9,jobStartMin:-100});
  const rg=await grace.run();
  assert.equal(rg.served,true);assert.equal(rg.reason,'DELIVERED');assert.deepEqual(grace.log.cancel,[]);
  assert.ok(grace.clock()>grace.deadlines.waitDeadlineMs,'ausgeliefert erst in der Grace nach der Wartefrist');
 },
 async successButNotVisibleFailsAfterSettle(mod){
  const s=sim(mod,{plans:[runPlan([0,'completed','success'])]});const r=await s.run();
  // Live steht unveraendert die bisherige Generation (Refresh 42744743112, 10.11.2026): keine Regression -> kein Rollback (Exit 4)
  assert.equal(r.reason,'NOT_DELIVERED_PRODUCTION_UNCHANGED');assert.equal(r.unchanged,true);assert.equal(r.served,false);
  assert.equal(s.log.dispatch.length,1);assert.ok(s.clock()>=s.deadlines.waitDeadlineMs,'erst nach der Wartefrist');
 },
 async successButOtherGenerationLiveStaysFailure(mod){
  // Live steht weder die neue noch die bisherige Generation: unklarer Zustand -> wie bisher Fehler (Rollback im Workflow)
  const s=sim(mod,{plans:[runPlan([0,'completed','success'])],otherAtMin:5});const r=await s.run();
  assert.equal(r.reason,'PRODUCTION_PUBLICATION_SLO_FAILED');assert.equal(r.unchanged,undefined);
 },
 async failedDispatchConsumesAttempt(mod){
  const s=sim(mod,{plans:[runPlan([0,'queued'],[1,'completed','success'])],deliveredAtMin:3,dispatchFails:1});const r=await s.run();
  assert.equal(r.served,true);assert.equal(s.log.dispatch.length,2);
  const bad=sim(mod,{plans:[],dispatchFails:9});assert.equal((await bad.run()).reason,'PRODUCTION_PUBLICATION_SLO_FAILED');assert.equal(bad.log.dispatch.length,3);
 },
 async cancelRechecksStatusBeforeCancelling(mod){
  // Beim Listen am Fristende queued, beim Neu-Lesen unmittelbar vor `gh run cancel` schon in_progress: nie abbrechen
  let t=T0,afterDeadlineCalls=0,dispatched=false;const cancels=[];
  const deadlines=mod.planDeadlines({jobStartMs:T0-25*MIN,nowMs:T0,limits:mod.LIMITS});
  const gh={dispatch:async()=>{dispatched=true;},cancel:async id=>{cancels.push(id);},listRuns:async()=>{
   if(!dispatched)return [];
   if(t>=deadlines.waitDeadlineMs)afterDeadlineCalls++;
   return [{databaseId:56,createdAt:new Date(T0+2000).toISOString(),status:afterDeadlineCalls>=2?'in_progress':'queued',conclusion:''}];}};
  const r=await mod.waitForDelivery({expected:EXPECTED,gh,generation:async()=>'gen-old',now:()=>t,sleep:async ms=>{t+=ms;},limits:mod.LIMITS,deadlines});
  assert.equal(r.served,false);assert.deepEqual(cancels,[],'in_progress wird nie abgebrochen');
 },
 async lateAppearingFirstDispatchIsStillTracked(mod){
  // Dispatch #1 erscheint erst nach 4 min (nach dem Re-Dispatch #2 bei 3 min); er ist ein eigener Lauf und verhindert weitere Dispatches
  const late=Object.assign(runPlan([0,'queued'],[2,'in_progress'],[5,'completed','success']),{hiddenMin:4});
  const s=sim(mod,{plans:[late,null,null],deliveredAtMin:9.5});const r=await s.run();
  assert.equal(r.served,true);assert.equal(s.log.dispatch.length,2,'kein dritter Dispatch, solange der spaete Lauf #1 aktiv ist');
 },
 async foreignOldRunsAreNotOwn(mod){
  // ein bereits vorhandener Lauf (Vorher-Menge, innerhalb der Uhrenabweichung) darf weder Re-Dispatch noch Fehler ausloesen
  const old=c=>({databaseId:7,createdAt:new Date(T0-20000).toISOString(),status:'completed',conclusion:c});
  const s=sim(mod,{plans:[runPlan([0,'queued'],[3,'in_progress'],[6,'completed','success'])],deliveredAtMin:6.5,extraKnown:[old('cancelled')]});
  const r=await s.run();assert.equal(r.served,true);assert.equal(s.log.dispatch.length,1);
  // eigener Lauf erscheint nie, fremder alter Lauf ist failure: kein PAGES_RUN_FAILED, sondern Re-Dispatch nach der Erscheinungsfrist
  const f=sim(mod,{plans:[null,runPlan([0,'queued'],[1,'completed','success'])],deliveredAtMin:6,extraKnown:[old('failure')]});
  const rf=await f.run();assert.equal(rf.served,true);assert.equal(f.log.dispatch.length,2);
 }
};
for(const [name,fn] of Object.entries(scenarios))test('Szenario: '+name,()=>fn(real));

test('judge: Urteil ueber eigene Laeufe',()=>{
 const J=real.judge,r=(status,conclusion='')=>({status,conclusion});
 assert.equal(J([]).verdict,'NONE');
 assert.equal(J([r('queued')]).verdict,'PENDING_ONLY');
 assert.equal(J([r('queued'),r('in_progress')]).verdict,'ACTIVE');
 assert.equal(J([r('completed','success')]).verdict,'SUCCESS');
 assert.equal(J([r('completed','cancelled')]).verdict,'SUPERSEDED');
 assert.equal(J([r('completed','failure')]).verdict,'FAILED');
 assert.equal(J([r('completed','cancelled'),r('completed','failure')]).verdict,'FAILED');
 assert.equal(J([r('completed','cancelled'),r('completed','success')]).verdict,'SUCCESS');
});

test('ownRuns: nur neue Laeufe seit dem Dispatch (Vorher-Menge und Alter)',()=>{
 const runs=[{databaseId:1,createdAt:new Date(T0-10*MIN).toISOString()},{databaseId:2,createdAt:new Date(T0+1000).toISOString()},{databaseId:3,createdAt:new Date(T0-30000).toISOString()}];
 assert.deepEqual(real.ownRuns(runs,{known:new Set(['2']),sinceMs:T0}).map(r=>r.databaseId),[3]); // 2 bekannt, 1 zu alt, 3 innerhalb der Uhrenabweichung
 assert.deepEqual(real.ownRuns(null,{known:new Set(),sinceMs:T0}),[]);
});

/* --- Frist-Rechnung --- */
const wf=loadYamlFile(here('../../../.github/workflows/company-intelligence-refresh.yml'));
const WF_TIMEOUT_MS=wf.jobs.refresh['timeout-minutes']*MIN;

test('Frist: Job-Timeout im Skript = timeout-minutes des Workflows (einzige Quelle)',()=>{
 assert.equal(real.LIMITS.jobTimeoutMs,WF_TIMEOUT_MS);assert.equal(VERIFY.jobTimeoutMs,WF_TIMEOUT_MS);
 assert.ok(Object.isFrozen(real.LIMITS));assert.equal(real.LIMITS.maxRedispatch,2);
});

test('Frist: Rechnung - Pipeline 56 min (gemessen 41-49 plus 6,3 durch publicMaxSeconds 1400), danach >= 40 min Warten, dann Live-QA-Budget und Reserve passen in das Job-Timeout',()=>{
 const L=real.LIMITS,jobStart=T0;
 const d=real.planDeadlines({jobStartMs:jobStart,nowMs:jobStart,limits:L});
 assert.equal(d.verifyDeadlineMs,jobStart+WF_TIMEOUT_MS-L.reserveMs,'Live-QA-Frist = Job-Timeout minus Reserve (wie refresh-live-verify.mjs)');
 assert.equal(d.waitDeadlineMs,d.verifyDeadlineMs-L.verifyCapMs,'Warten endet ein volles Live-QA-Budget vor der QA-Frist');
 const pipelineEnd=jobStart+L.pipelineMaxMs;
 assert.ok(d.waitDeadlineMs-pipelineEnd>=L.minWaitMs,'>= 40 min Wartefrist nach dem Pipelineende');
 assert.equal(real.guaranteedWaitMs(L),d.waitDeadlineMs-pipelineEnd);
 assert.equal(real.guaranteedWaitMs(L),49*MIN,'140 - 10 - 25 - 56');
 // Worst Case: Warten bis zur harten Frist, danach bleibt mindestens minVerify; Reserve fuer Rollback bleibt immer unberuehrt
 assert.ok(d.hardDeadlineMs<d.verifyDeadlineMs&&d.verifyDeadlineMs-d.hardDeadlineMs>=L.minVerifyMs);
 assert.ok(d.verifyDeadlineMs+L.reserveMs===jobStart+WF_TIMEOUT_MS,'Rollback-Schritt laeuft innerhalb des Job-Timeouts');
 assert.ok(d.hardDeadlineMs+L.minVerifyMs+L.reserveMs<=jobStart+WF_TIMEOUT_MS);
 assert.ok(L.reserveMs>=10*MIN);
 // die frueheren 15 min waeren fuer sieben serielle Pages-Laeufe zu je 6 min zu knapp
 assert.ok(L.minWaitMs>=7*6*MIN-2*MIN);
});

test('Frist: ohne Jobstart 15 min ab jetzt (fail-closed, nie unbegrenzt)',()=>{
 const d=real.planDeadlines({jobStartMs:null,nowMs:T0});assert.equal(d.waitDeadlineMs,T0+15*MIN);
});

test('Frist: simulierter Worst Case - Lauf endet in der letzten Minute der Wartefrist, Verify hat danach noch sein Budget',async()=>{
 const s=sim(real,{plans:[runPlan([0,'queued'],[48,'in_progress'],[49,'completed','success'])],deliveredAtMin:49.5});
 const r=await s.run();assert.equal(r.served,true);
 assert.ok(s.clock()<=s.deadlines.waitDeadlineMs);assert.ok(s.deadlines.verifyDeadlineMs-s.clock()>=real.LIMITS.verifyCapMs);
});

/* --- Workflow-Vertrag --- */
const steps=wf.jobs.refresh.steps,deploy=steps.find(s=>s.id==='deploy_live'),rollback=steps.find(s=>/^Fail closed on actual production regression/.test(s.name||''));

test('Workflow: Deploy-Verify nutzt das Wartescript statt Einmal-Dispatch und 15-min-Schleife',()=>{
 const run=deploy.run;
 assert.match(run,/node scripts\/company_intelligence\/refresh-dispatch-wait\.mjs --health "\$RUNNER_TEMP\/ci-refresh\/health\.json"/);
 assert.doesNotMatch(run,/gh workflow run pages-release/,'kein Einmal-Dispatch ohne Lauf-ID mehr');
 assert.doesNotMatch(run,/15\*60000|Date\.now\(\)\+/,'keine feste 15-min-Frist im Workflow');
 const closed=run.indexOf('refresh-publication.mjs closed'),wait=run.indexOf('refresh-dispatch-wait.mjs'),verify=run.indexOf('refresh-live-verify.mjs'),observe=run.indexOf('refresh-run.mjs observe');
 assert.ok(closed>=0&&closed<wait&&wait<verify&&verify<observe);
 assert.equal(deploy.env.GH_TOKEN,'${{ secrets.GITHUB_TOKEN }}');
 assert.equal(deploy['continue-on-error'],undefined);assert.equal(deploy.if,'inputs.verification != true');
});

test('Workflow: Rollback-Schritt unveraendert fail-closed; Rechte, ADR-005 und Beleg-Upload',()=>{
 assert.equal(rollback.if,"failure() && steps.deploy_live.outcome == 'failure' && steps.deploy_live.outputs.production_unchanged != 'true' && inputs.verification != true");
 assert.deepEqual(wf.permissions,{contents:'read',actions:'write'});
 for(const s of steps)if(s.run)assert.doesNotMatch(s.run,/\$\{\{\s*inputs\./,'Eingabe im run-Block: '+(s.name||s.id));
 assert.match(wf.concurrency.group,/company-intelligence-continuous-/);assert.equal(wf.concurrency['cancel-in-progress'],false);
 const upload=steps.find(s=>String(s.uses).startsWith('actions/upload-artifact')&&/health/.test(String(s.with?.name)));
 assert.match(upload.with.path,/dispatch-wait\.json/);
 const rec=steps.find(s=>/^Record job start/.test(s.name||''));assert.ok(steps.indexOf(rec)<steps.indexOf(deploy));
});

test('Skript: kein Rollback, kein Gate, kein R2; gh nur dispatch/list/cancel und lesend run view (Jobliste)',()=>{
 const code=readFileSync(here('../refresh-dispatch-wait.mjs'),'utf8').replace(/\/\*[\s\S]*?\*\//,'');
 assert.doesNotMatch(code,/refresh-run|production-release|s3-driver|VU_HISTORY|rollback\(/i);
 assert.doesNotMatch(code,/\$\{\{/);
 const ghCalls=[...code.matchAll(/run\('gh',\[([^\]]*)\]/g)].map(m=>m[1].split(',')[0]+m[1].split(',')[1]);
 assert.deepEqual(ghCalls.sort(),["'run''cancel'","'run''list'","'run''list'","'run''view'","'workflow''run'"],'zwei lesende Listen: eigene Laeufe und aktive Pages-Laeufe (waitForFreeGroup)');
});

test('CLI: ohne --health bzw. ohne erwartete Generation scheitert fail-closed (kein Dispatch)',async()=>{
 const io={gh:{dispatch:async()=>{throw Error('darf nicht dispatchen');},listRuns:async()=>[],cancel:async()=>{}}};
 assert.equal((await real.main([],{},io)).reason,'HEALTH_MISSING');
 assert.equal((await real.main(['--health','/nonexistent/health.json'],{},io)).reason,'EXPECTED_GENERATION_UNKNOWN');
});

/* --- Mutationstests: jede Zusicherung muss eine absichtliche Verschlechterung des Skripts bemerken --- */
const sourceText=readFileSync(here('../refresh-dispatch-wait.mjs'),'utf8');
const verifyUrl=pathToFileURL(here('../refresh-live-verify.mjs')).href;
async function load(mutate){
 const src=mutate(sourceText).replace("'./refresh-live-verify.mjs'",JSON.stringify(verifyUrl));
 return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64')+'#'+Math.random());
}
const mutants={
 'Re-Dispatch-Obergrenze entfernt':s=>s.replace('maxRedispatch:2','maxRedispatch:99'),
 'echter Fehler wird wiederholt statt sofort beendet':s=>s.replace("if(j.verdict==='FAILED'){","if(false){"),
 'Vor-Deploy-Ausnahme gilt fuer jeden Fehler (auch nach dem Deploy)':s=>s.replace("export function preDeployFailure(run,jobs){","export function preDeployFailure(run,jobs){return true;"),
 'Re-Dispatch auch bei bereits ausgelieferter Generation':s=>s.replace("if(!requireOwnSuccess&&await served())return 'SERVED';\n","")
  ,
 'cancelled gilt nicht als verdraengt':s=>s.replace("const SUPERSEDED=new Set(['cancelled','skipped'])","const SUPERSEDED=new Set([])"),
 'Rollback schon vor Fristende (Frist ignoriert)':s=>s.replace('if(t>=deadlines.waitDeadlineMs){','if(t>=deadlines.waitDeadlineMs-3600000+0*1&&true){'),
 'wartender eigener Lauf bleibt nach Fristende bestehen':s=>s.replace("try{await gh.cancel(id);","try{"),
 'laufender Lauf wird ohne Grace sofort aufgegeben':s=>s.replace("if((j.verdict==='ACTIVE'||settling)&&t<deadlines.hardDeadlineMs)","if(false)"),
 'alte 15-min-Wartefrist':s=>s.replace('waitDeadlineMs:verifyDeadlineMs-limits.verifyCapMs','waitDeadlineMs:jobStartMs+15*60000'),
 'Vorher-Menge ignoriert (fremde alte Laeufe zaehlen als eigen)':s=>s.replace('!known.has(String(r.databaseId))&&',''),
 'Obergrenze gibt sofort auf statt bis zur Wartefrist zu lesen':s=>s.replace("capped=true;lastReason=reason;note('redispatch-limit-reached',{reason});","return finish(result(false,'REDISPATCH_LIMIT_REACHED'));"),
 'Vorher-Menge je Dispatch neu gebildet (spaeter Lauf #1 geht verloren)':s=>s.replace('if(known===null){','if(true){'),
 'kein Status-Recheck vor dem Abbruch':s=>s.replace("if(!r||!PENDING.has(r.status)){note('cancel-skipped',{id,status:r?.status??'unknown'});return;}",""),
 'Erscheinungsfrist wird ignoriert':s=>s.replace("t-dispatchedAt>=limits.appearMs","t-dispatchedAt>=0"),
 'unveraendert-Ausnahme auch ohne eigenen erfolgreichen Lauf':s=>s.replace("(verdict!=='SUCCESS'&&verdict!=='PENDING_ONLY')||",""),
 'nur wartender eigener Lauf bei unveraenderter Produktion rollt zurueck (alter Stand)':s=>s.replace("if(j.verdict==='PENDING_ONLY'&&await productionUnchanged('PENDING_ONLY'))return","if(false)return"),
 'unveraendert-Ausnahme ohne Vergleich mit der bisherigen Generation':s=>s.replace("return (await current())===baseline;","return true;")
};
for(const [name,mutate] of Object.entries(mutants)){
 test('Mutation erkannt: '+name,async()=>{
  const mod=await load(mutate);
  const real_=await load(s=>s); // Gegenprobe: unveraendert besteht alles
  for(const fn of Object.values(scenarios))await fn(real_);
  let failed=0;
  for(const fn of Object.values(scenarios)){try{await fn(mod);}catch{failed++;}}
  if(name.startsWith('alte 15-min')){ // wird zusaetzlich ueber die Frist-Rechnung erkannt
   const d=mod.planDeadlines({jobStartMs:T0,nowMs:T0});assert.ok(d.waitDeadlineMs-(T0+mod.LIMITS.pipelineMaxMs)<mod.LIMITS.minWaitMs);failed++;
  }
  assert.ok(failed>0,'Mutant ueberlebt: '+name);
 });
}

/* Vor-Deploy-Fehler (Pages-Lauf 38798770814, 15.10. 20:10:51: Pin-Schritt `terminated`, deploy nie gelaufen). */
const PRE=[{name:'package',status:'completed',conclusion:'failure'},{name:'deploy',status:'completed',conclusion:'skipped'},{name:'company-intelligence-live',status:'completed',conclusion:'skipped'}];
const failedRun=runPlan([0,'queued'],[1,'in_progress'],[4,'completed','failure']),okRun=runPlan([0,'queued'],[1,'in_progress'],[6,'completed','success']);
test('preDeployFailure: nur package failure ohne jeden Deploy-Versuch; jede andere oder unklare Jobliste ist ein echter Fehler',()=>{
 const f={conclusion:'failure'};
 assert.equal(real.preDeployFailure(f,PRE),true);
 assert.equal(real.preDeployFailure(f,[PRE[0]]),true,'Folgejobs noch nicht angelegt');
 assert.equal(real.preDeployFailure({conclusion:'timed_out'},PRE),false);
 assert.equal(real.preDeployFailure(f,[PRE[0],{...PRE[1],conclusion:'failure'}]),false,'Deploy gescheitert');
 assert.equal(real.preDeployFailure(f,[PRE[0],{...PRE[1],conclusion:'success'},{...PRE[2],conclusion:'failure'}]),false,'ausgeliefert, Live-QA gescheitert');
 assert.equal(real.preDeployFailure(f,[PRE[0],{...PRE[1],status:'in_progress',conclusion:null}]),false);
 assert.equal(real.preDeployFailure(f,[{...PRE[0],conclusion:'success'},PRE[1]]),false);
 assert.equal(real.preDeployFailure(f,[]),false);assert.equal(real.preDeployFailure(f,null),false);assert.equal(real.preDeployFailure(f,[PRE[0],PRE[0]]),false);
});
test('eigener Lauf scheitert vor dem Deploy: Re-Dispatch statt Rollback, Auslieferung durch den naechsten Lauf',async()=>{
 const s=sim(real,{plans:[failedRun,okRun],jobs:[PRE],deliveredAtMin:12});const r=await s.run();
 assert.equal(r.served,true);assert.equal(r.reason,'DELIVERED');assert.equal(s.log.dispatch.length,2);
 assert.ok(r.log.some(e=>e.event==='redispatch'&&e.reason==='RUN_FAILED_BEFORE_DEPLOY'));
});
test('Vor-Deploy-Fehler wiederholt: nach der Obergrenze sofort PAGES_RUN_FAILED, nicht erst nach der Wartefrist',async()=>{
 const s=sim(real,{plans:[failedRun,failedRun,failedRun,failedRun],jobs:[PRE,PRE,PRE,PRE]});const r=await s.run();
 assert.equal(r.served,false);assert.equal(r.reason,'PAGES_RUN_FAILED');assert.equal(s.log.dispatch.length,3,'1 + hoechstens 2');
 assert.ok(s.clock()<s.deadlines.waitDeadlineMs,'deterministischer Fehler endet vor der Frist');
});
test('Fehler nach dem Deploy, unlesbare oder fehlende Jobliste: weiterhin sofort echter Fehler ohne Wiederholung',async()=>{
 for(const jobs of [[[PRE[0],{...PRE[1],conclusion:'success'},{...PRE[2],conclusion:'failure'}]],[()=>{throw Error('gh');}],null]){
  const s=sim(real,{plans:[failedRun,okRun],jobs,deliveredAtMin:12});const r=await s.run();
  assert.equal(r.reason,'PAGES_RUN_FAILED');assert.equal(s.log.dispatch.length,1);
 }
});
test('Replay Refresh-Lauf 37 (15.10.): Dispatch 19:59:27, verdraengt 20:02:47, fremde Auslieferung 20:17:45 (+CDN) -> ausgeliefert statt Rollback',async()=>{
 // Jobstart 19:54:51 = 4,6 min vor dem Dispatch; die alte feste 15-min-Frist endete 20:14:34 (Minute 15,1).
 for(const cdnMin of [0,10]){
  const cancelled=runPlan([0,'queued'],[3.33,'completed','cancelled']);
  const s=sim(real,{plans:[cancelled,cancelled,cancelled],jobStartMin:-34.6,deliveredAtMin:18.3+cdnMin});const r=await s.run();
  assert.equal(r.served,true,String(cdnMin));assert.equal(r.reason,'DELIVERED');assert.ok(s.clock()-T0>15.1*MIN,'nach der alten Frist ausgeliefert');
  assert.ok(s.clock()<s.deadlines.waitDeadlineMs);assert.deepEqual(s.log.cancel,[]);
 }
 // Dieselbe Kette, aber der Re-Dispatch landet im Pin-Abbruch wie 38798770814: kein sofortiger Rollback mehr.
 const s=sim(real,{plans:[runPlan([0,'queued'],[3.33,'completed','cancelled']),failedRun,okRun],jobs:[[],PRE],jobStartMin:-34.6,deliveredAtMin:18.3});
 const r=await s.run();assert.equal(r.served,true);assert.equal(r.reason,'DELIVERED');
});
// Auch gegen die Mutanten: Vor-Deploy-Fehler mit Re-Dispatch, Obergrenze und Fehler nach dem Deploy.
scenarios.preDeployRedispatchDelivers=async mod=>{
 const s=sim(mod,{plans:[failedRun,okRun],jobs:[PRE],deliveredAtMin:12});const r=await s.run();
 assert.equal(r.reason,'DELIVERED');assert.equal(s.log.dispatch.length,2);
};
scenarios.preDeployCapThenImmediateFailure=async mod=>{
 const s=sim(mod,{plans:[failedRun,failedRun,failedRun,failedRun],jobs:[PRE,PRE,PRE,PRE]});const r=await s.run();
 assert.equal(r.reason,'PAGES_RUN_FAILED');assert.equal(s.log.dispatch.length,3);assert.ok(s.clock()<s.deadlines.waitDeadlineMs);
};
scenarios.postDeployFailureImmediate=async mod=>{
 const s=sim(mod,{plans:[failedRun,okRun],jobs:[[PRE[0],{...PRE[1],conclusion:'success'},{...PRE[2],conclusion:'failure'}]],deliveredAtMin:12});const r=await s.run();
 assert.equal(r.reason,'PAGES_RUN_FAILED');assert.equal(s.log.dispatch.length,1);
};

/* --- Universe-Release (company-intelligence-universe-release.yml): --expected/--wait-minutes, Anlass activate 42633299211 --- */
test('UR-1 Universe-CLI: verdraengter Dispatch wird neu dispatcht und die erwartete Generation abgewartet',async()=>{
 let t=T0,n=0;const dispatched=[];const runs=[];
 const gh={dispatch:async()=>{dispatched.push(t);runs.push({databaseId:5000+n,createdAt:new Date(t+2000).toISOString(),status:'queued',conclusion:'',at:t,first:n===0});n++;},
  listRuns:async()=>runs.map(r=>r.first&&t-r.at>=MIN?{...r,status:'completed',conclusion:'cancelled'}:!r.first&&t-r.at>=5*MIN?{...r,status:'completed',conclusion:'success'}:r),
  cancel:async()=>{},jobs:async()=>[]};
 const gen='a'.repeat(24);
 const r=await real.main(['--expected',gen,'--wait-minutes','40'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},
  generation:async()=>dispatched.length>=2&&t-dispatched[1]>=6*MIN?gen:'b'.repeat(24)});
 assert.equal(r.served,true);assert.equal(r.reason,'DELIVERED');assert.equal(dispatched.length,2,'verdraengter erster Dispatch -> genau ein Neu-Dispatch');
});

test('UR-2 Universe-CLI: Frist aus --wait-minutes, fail-closed bei fehlender oder ungueltiger Eingabe (kein Dispatch)',async()=>{
 const d=real.fixedDeadlines({nowMs:T0,minutes:40});
 assert.equal(d.waitDeadlineMs,T0+40*MIN);assert.equal(d.hardDeadlineMs,T0+50*MIN);
 const io={gh:{dispatch:async()=>{throw Error('darf nicht dispatchen');},listRuns:async()=>[],cancel:async()=>{}}};
 assert.equal((await real.main(['--expected','zz','--wait-minutes','40'],{},io)).reason,'EXPECTED_GENERATION_UNKNOWN');
 assert.equal((await real.main(['--expected','a'.repeat(24)],{},io)).reason,'WAIT_MINUTES_INVALID');
 assert.equal((await real.main(['--expected','a'.repeat(24),'--wait-minutes','500'],{},io)).reason,'WAIT_MINUTES_INVALID');
 // nie ausgeliefert: Ende erst nach der Wartefrist, hoechstens 3 Dispatches
 let t=T0;const ds=[];const gh={dispatch:async()=>{ds.push(t);},listRuns:async()=>[],cancel:async()=>{}};
 const r=await real.main(['--expected','a'.repeat(24),'--wait-minutes','40'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},generation:async()=>'b'.repeat(24)});
 assert.equal(r.served,false);assert.equal(ds.length,3);assert.ok(t>=T0+40*MIN,'nicht vor Fristende aufgeben');
});

/* --- Pruefung Steuerung 09.11.2026 zu #1744, MAJOR 2: im Universe-Modus erst Erfolg, wenn der eigene Pages-Lauf success ist --- */
test('UR-4 strenger Modus: sichtbare Generation bei noch laufendem eigenen Lauf ist KEIN Erfolg; erst nach success',async()=>{
 let t=T0;const gen='c'.repeat(24);const runs=[];
 const gh={dispatch:async()=>{runs.push({databaseId:7000,createdAt:new Date(t+2000).toISOString(),at:t});},
  listRuns:async()=>runs.map(r=>t-r.at<20*MIN?{...r,status:'in_progress',conclusion:''}:{...r,status:'completed',conclusion:'success'}),cancel:async()=>{}};
 // Generation ist ab Minute 3 sichtbar, der eigene Lauf aber erst ab Minute 20 abgeschlossen
 const r=await real.main(['--expected',gen,'--wait-minutes','40'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},
  generation:async()=>t-T0>=3*MIN?gen:'d'.repeat(24)});
 assert.equal(r.served,true);
 assert.ok(t-T0>=20*MIN,'Erfolg erst nach Abschluss des eigenen Laufs, nicht bei erster Sichtbarkeit');
});

test('UR-5 strenger Modus: eigener Lauf rot trotz sichtbarer Generation -> kein Erfolg (echter Fehler)',async()=>{
 let t=T0;const gen='e'.repeat(24);const runs=[];
 const gh={dispatch:async()=>{runs.push({databaseId:7100,createdAt:new Date(t+2000).toISOString(),at:t});},
  listRuns:async()=>runs.map(r=>t-r.at<8*MIN?{...r,status:'in_progress',conclusion:''}:{...r,status:'completed',conclusion:'failure'}),cancel:async()=>{},
  jobs:async()=>[{name:'package',status:'completed',conclusion:'success'},{name:'deploy',status:'completed',conclusion:'success'},{name:'company-intelligence-live',status:'completed',conclusion:'failure'}]};
 const r=await real.main(['--expected',gen,'--wait-minutes','40'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},generation:async()=>gen});
 assert.equal(r.served,false);assert.equal(r.reason,'PAGES_RUN_FAILED');
});

test('UR-6 Refresh-Modus (--health) bleibt: sichtbare Generation genuegt wie bisher',async()=>{
 const s=sim(real,{plans:[runPlan([0,'queued'],[2,'in_progress'],[30,'completed','success'])],deliveredAtMin:3});
 const r=await s.run();assert.equal(r.served,true);assert.ok(s.clock()-T0<10*MIN);
});

/* --- Refresh 42744743112 (10.11.2026): Pages deployte 2ff33541 mit demselben Commit wie zuvor, live blieb e1d74267 ---
   Der Fail-closed-Schritt rollte zurueck, setzte ROLLBACK_46 und schaltete den gesunden Vollumfang ab. Jetzt: Exit 4, Gate bleibt. */
test('UC-1 Workflow: Exit 4 (live unveraendert) ueberspringt Rollback und disable, der Lauf wird trotzdem rot',()=>{
 const run=deploy.run;
 assert.match(run,/refresh-dispatch-wait\.mjs --health [^\n]*\|\| wait_rc=\$\?/);
 assert.match(run,/if \[ "\$wait_rc" -eq 4 \]; then\n\s*echo "production_unchanged=true" >> "\$GITHUB_OUTPUT"[\s\S]*?exit 1\n\s*fi/);
 assert.match(run,/if \[ "\$wait_rc" -ne 0 \]; then exit "\$wait_rc"; fi/,'jeder andere Fehler bleibt Fehler (Fail closed)');
 assert.match(rollback.if,/steps\.deploy_live\.outputs\.production_unchanged != 'true'/);
 const red=steps.find(s=>/^Delivery not taken over/.test(s.name||''));
 assert.ok(red,'eigener roter Schritt');assert.equal(red.if,"always() && steps.deploy_live.outputs.production_unchanged == 'true'");
 assert.match(red.run,/exit 1/);assert.doesNotMatch(red.run,/refresh-run\.mjs|production-release\.mjs|gh workflow run/);
});

test('UC-2 CLI: Exit-Code 4 nur fuer NOT_DELIVERED_PRODUCTION_UNCHANGED, im Universe-Modus nie',async()=>{
 assert.equal(real.UNCHANGED_EXIT,4);assert.equal(real.UNCHANGED_REASON,'NOT_DELIVERED_PRODUCTION_UNCHANGED');
 // Universe-Release (--expected): eigener Lauf success, live unveraendert -> weiterhin Fehler (dort entscheidet die Recovery)
 let t=T0;const runs=[];const gen='f'.repeat(24);
 const gh={dispatch:async()=>{runs.push({databaseId:7300,createdAt:new Date(t+2000).toISOString(),status:'completed',conclusion:'success'});},listRuns:async()=>runs,cancel:async()=>{}};
 const r=await real.main(['--expected',gen,'--wait-minutes','10'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},generation:async()=>'0'.repeat(24)});
 assert.equal(r.served,false);assert.notEqual(r.reason,real.UNCHANGED_REASON);
});


/* ---- waitForFreeGroup (Steuerung 23.11.2026, Auftrag c) ---- */
const clock=()=>{let t=T0;return {now:()=>t,sleep:async ms=>{t+=ms;}};};
test('FG-1 waitForFreeGroup: sofort frei -> keine Wartezeit; belegt -> wartet bis frei; Grenze und unlesbar dispatchen trotzdem',async()=>{
 let c=clock(),busy=3;
 const free=await real.waitForFreeGroup({gh:{activeRuns:async()=>[]},...c,maxMs:20*MIN});
 assert.deepEqual([free.free,free.waitedMs,free.polls],[true,0,1]);
 c=clock();
 const later=await real.waitForFreeGroup({gh:{activeRuns:async()=>{busy--;return busy>0?[{databaseId:1}]:[];}},...c,maxMs:20*MIN});
 assert.equal(later.free,true);assert.equal(later.polls,3);assert.equal(later.waitedMs,2*real.LIMITS.pollMs);
 c=clock();
 const stuck=await real.waitForFreeGroup({gh:{activeRuns:async()=>[{databaseId:1},{databaseId:2}]},...c,maxMs:2*MIN});
 assert.deepEqual([stuck.free,stuck.reason,stuck.busy],[false,'BUSY_AT_LIMIT',2]);assert.ok(stuck.waitedMs>=2*MIN&&stuck.waitedMs<2*MIN+real.LIMITS.pollMs+1);
 c=clock();
 const broken=await real.waitForFreeGroup({gh:{activeRuns:async()=>{throw Error('gh down');}},...c,maxMs:20*MIN});
 assert.deepEqual([broken.free,broken.reason,broken.waitedMs],[null,'UNREADABLE',0],'unlesbar: nicht warten, dispatchen');
 c=clock();
 assert.equal((await real.waitForFreeGroup({gh:{activeRuns:async()=>[{databaseId:1}]},...c,maxMs:0})).reason,'DISABLED','ohne Minuten: aus (Refresh-Verhalten unveraendert)');
 assert.equal((await real.waitForFreeGroup({gh:{},...c,maxMs:5*MIN})).reason,'DISABLED','ohne activeRuns: aus');
});
test('FG-2 CLI: --wait-free-minutes wartet VOR dem ersten Dispatch; das Wartebudget nach dem Dispatch bleibt voll; ungueltig scheitert ohne Dispatch',async()=>{
 const gen='b'.repeat(24);let t=T0,busy=4;const events=[];
 const gh={
  activeRuns:async()=>{events.push('active');busy--;return busy>0?[{databaseId:9}]:[];},
  dispatch:async()=>{events.push('dispatch@'+(t-T0)/MIN);},
  listRuns:async()=>events.includes('dispatch@'+((t-T0)/MIN))||events.some(e=>e.startsWith('dispatch'))?[{databaseId:1,createdAt:new Date(t).toISOString(),status:'completed',conclusion:'success'}]:[],
  cancel:async()=>{}
 };
 const r=await real.main(['--expected',gen,'--wait-minutes','40','--wait-free-minutes','20'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},generation:async()=>gen});
 assert.equal(r.served,true);
 const firstDispatch=events.findIndex(e=>e.startsWith('dispatch'));
 assert.ok(firstDispatch>0&&events.slice(0,firstDispatch).every(e=>e==='active'),'erst Abfragen der Gruppe, dann Dispatch: '+events.join(','));
 assert.equal(events.filter(e=>e==='active').length,4);
 const io={gh:{dispatch:async()=>{throw Error('darf nicht dispatchen');}},now:()=>t,sleep:async()=>{},generation:async()=>gen};
 for(const bad of ['-1','61','abc'])assert.equal((await real.main(['--expected',gen,'--wait-minutes','40','--wait-free-minutes',bad],{},io)).reason,'WAIT_FREE_MINUTES_INVALID',bad);
});
test('FG-3 verdraengter Dispatch bei belegter Gruppe: nach dem Warten dispatchen, Verdraengung erkennen, neu dispatchen, ausliefern',async()=>{
 const gen='c'.repeat(24);let t=T0,n=0;const runs=[];const log=[];
 const gh={
  activeRuns:async()=>[],
  dispatch:async()=>{n++;log.push('dispatch'+n);runs.push({databaseId:100+n,createdAt:new Date(t+1000).toISOString(),status:n===1?'completed':'completed',conclusion:n===1?'cancelled':'success'});},
  listRuns:async()=>runs.slice(),cancel:async()=>{}
 };
 const r=await real.main(['--expected',gen,'--wait-minutes','40','--wait-free-minutes','5'],{},{gh,now:()=>t,sleep:async ms=>{t+=ms;},generation:async()=>n>=2?gen:'old'});
 assert.equal(r.served,true);assert.equal(r.dispatches,2,'erster Dispatch verdraengt, zweiter liefert');assert.deepEqual(log,['dispatch1','dispatch2']);
});
test('FG-4 Mutant: ohne Warten vor dem ersten Dispatch faellt FG-2 auf (Reihenfolge ist geprueft)',()=>{
 const src=readFileSync(here('../refresh-dispatch-wait.mjs'),'utf8');
 assert.match(src,/const free=await waitForFreeGroup\(\{gh,now:clock,sleep,maxMs:waitFreeMinutes\*60000\}\);[\s\S]*const deadlines=given\?fixedDeadlines\(\{nowMs:clock\(\)/,'Warten kommt vor der Fristrechnung');
});
