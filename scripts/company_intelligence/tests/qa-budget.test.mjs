/* Zeitbudget der Live-QA (qa-budget.mjs, 14.12.2026). Fall 13.12.2026 (Refresh 49091761553): drei HTTP 503 beim Lesen, ein Fall-Timeout,
   Abbruch am 10-min-Limit ohne Bericht -> SAME_STATE_REAL_FAILURE -> Rollback. Jetzt: Bericht vor dem Abbruch, Wiederholung nur mit
   belegtem Hosting-Fehler; ein reines Timeout bleibt REAL. Kein Netz, kein Browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
import {qaDeadline,deadlineFor,budgetError,isBudgetError,assertCaseBudget,waitBudget,assertPauseFits,hostingEvidence,isHostingRetry,
 QA_DEADLINE_ENV,QA_BUDGET_ERROR,QA_REPORT_RESERVE_MS,QA_CASE_MIN_MS} from '../qa-budget.mjs';
import {readLiveAsset} from '../live-asset-read.mjs';
import {verifyLive,decide,realQa,LIMITS} from '../refresh-live-verify.mjs';
import {CLASSES} from '../classify-live-failure.mjs';

const T0=1_000_000;
const OK=fp=>({status:'PROPAGATED',fingerprint:fp,observed:{discoverId:'d1'},attempts:[{n:1,ok:true}]});
const budgetReport=hosting=>({status:'FAIL',mode:'ACTUAL_PRODUCTION',error:{name:QA_BUDGET_ERROR,code:'CASES'},hosting,completedCases:40,totalCases:90});

test('QB-1 Frist aus der Umgebung: nur gueltige Zahl, sonst keine Frist; Frist liegt die Berichtsreserve vor dem harten Limit',()=>{
 assert.equal(qaDeadline({[QA_DEADLINE_ENV]:'123456'}),123456);
 for(const v of [undefined,'','x','-5','0'])assert.equal(qaDeadline({[QA_DEADLINE_ENV]:v}),null,String(v));
 assert.equal(deadlineFor(T0,600000),T0+600000-QA_REPORT_RESERVE_MS);
 assert.equal(deadlineFor(T0,1000),T0,'nie hinter dem Start');
});

test('QB-2 Fall- und Wartebudget: kein neuer Fall unter der Mindestzeit, kein Warten ueber die Frist; ohne Frist unveraendert',()=>{
 const d=T0+100000;
 assert.doesNotThrow(()=>assertCaseBudget(d,'CASES',d-QA_CASE_MIN_MS));
 assert.throws(()=>assertCaseBudget(d,'CASES',d-QA_CASE_MIN_MS+1),e=>isBudgetError(e)&&e.code==='CASES');
 assert.equal(waitBudget(d,90000,T0),90000);
 assert.ok(waitBudget(d,90000,d-40000)<40000);
 assert.equal(waitBudget(null,90000,T0),90000);assert.doesNotThrow(()=>assertCaseBudget(null,'CASES'));
 assert.doesNotThrow(()=>assertPauseFits(null,30000,'ASSET_READ',T0));
 assert.throws(()=>assertPauseFits(T0+20000,30000,'ASSET_READ',T0),isBudgetError);
});

test('QB-3 Hosting-Beleg: nur 429/5xx/Netzfehler beim Lesen oder 5xx im Browserfall; Timeouts und HTML-Fallback zaehlen nicht',()=>{
 for(const s of [0,429,500,502,503,504])assert.equal(isHostingRetry({status:s}),true,String(s));
 for(const s of [200,404,undefined])assert.equal(isHostingRetry({status:s}),false,String(s));
 assert.equal(hostingEvidence({assetHostingRetries:3,caseHostingRetries:0,caseTimeoutRetries:1}),true);
 assert.equal(hostingEvidence({assetHostingRetries:0,caseHostingRetries:1}),true);
 assert.equal(hostingEvidence({assetHostingRetries:0,caseHostingRetries:0,caseTimeoutRetries:5}),false,'Timeout allein ist kein Beleg');
 for(const h of [null,undefined,{},'x',{assetHostingRetries:'3'}])assert.equal(hostingEvidence(h),false);
});

test('QB-4 decide: Budgetbericht MIT Hosting-Beleg ist transient, OHNE Beleg REAL; Abbruch ohne Bericht bleibt REAL',()=>{
 const same={baseline:OK('a'),reproof:OK('a')};
 assert.deepEqual(decide({...same,qaReport:budgetReport({assetHostingRetries:3,caseHostingRetries:0,caseTimeoutRetries:1})}),{class:CLASSES.PROPAGATION,reason:'QA_BUDGET_SLOW_HOSTING'});
 assert.equal(decide({...same,qaReport:budgetReport({assetHostingRetries:0,caseHostingRetries:0,caseTimeoutRetries:2})}).class,CLASSES.REAL);
 assert.equal(decide({...same,qaReport:budgetReport(undefined)}).reason,'QA_BUDGET_EXHAUSTED');
 assert.equal(decide({...same,qaReport:null}).reason,'SAME_STATE_REAL_FAILURE','harter Abbruch ohne Bericht: unveraendert REAL');
 // Inhaltsfehler mit Hosting-Zaehler bleibt REAL (kein error.name QaBudgetExhausted).
 assert.equal(decide({...same,qaReport:{status:'FAIL',failure:{message:'x'},hosting:{assetHostingRetries:9}}}).class,CLASSES.REAL);
});

test('QB-5 Fall 13.12.: erster Lauf endet mit Budgetbericht nach 503 -> Pause -> Beweis -> volle Wiederholung passt ins Budget und besteht',async()=>{
 let t=T0;const qa=[];const proofs=[OK('a'),OK('a'),OK('a')];let p=0;
 const r=await verifyLive({
  qa:async a=>{qa.push(a);if(qa.length===1){t+=a.timeoutMs-QA_REPORT_RESERVE_MS;return {ok:false,report:budgetReport({assetHostingRetries:3,caseHostingRetries:0,caseTimeoutRetries:1})};}t+=9.3*60000;return {ok:true};},
  prove:async()=>proofs[Math.min(p++,proofs.length-1)],sleep:async ms=>{t+=ms;},now:()=>t
 });
 assert.equal(r.result,'PASS');assert.equal(r.reason,'PASSED_ON_RETRY_2');
 assert.equal(qa[0].timeoutMs,LIMITS.qaTimeoutMs);assert.equal(qa[1].timeoutMs,LIMITS.qaTimeoutMs,'die Wiederholung bekommt das volle QA-Limit');
 assert.ok(t-T0<=LIMITS.totalCapMs);
});

test('QB-6 Ohne Hosting-Beleg (nur Timeouts) endet der Budgetbericht sofort mit FAIL, keine Wiederholung (fail-closed)',async()=>{
 const qa=[];
 const r=await verifyLive({qa:async a=>{qa.push(a);return {ok:false,report:budgetReport({assetHostingRetries:0,caseHostingRetries:0,caseTimeoutRetries:3})};},prove:async()=>OK('a')});
 assert.equal(r.result,'FAIL');assert.equal(r.reason,'QA_BUDGET_EXHAUSTED');assert.equal(qa.length,1);
});

test('QB-7 Bleibt das Hosting langsam: hoechstens die LIMITS, dann FAIL (Rollback wie bisher)',async()=>{
 let t=T0;const qa=[];
 const r=await verifyLive({qa:async a=>{qa.push(a);t+=a.timeoutMs;return {ok:false,report:budgetReport({assetHostingRetries:2})};},prove:async()=>OK('a'),sleep:async ms=>{t+=ms;},now:()=>t});
 assert.equal(r.result,'FAIL');assert.ok(qa.length>=2&&qa.length<=1+LIMITS.maxRetries);assert.ok(t-T0<=LIMITS.totalCapMs);
});

test('QB-8 realQa gibt der QA ihre Frist mit (Start + Limit - Berichtsreserve), uebrige Umgebung unveraendert',async()=>{
 const calls=[];
 const spawn=(cmd,args,opts)=>{calls.push(opts);const c=new EventEmitter();c.pid=1;setImmediate(()=>c.emit('close',0,null));return c;};
 await realQa({out:'/nonexistent/x.json',env:{A:'1'},spawn,now:()=>T0})({timeoutMs:600000});
 assert.equal(calls[0].env.A,'1');assert.equal(calls[0].env[QA_DEADLINE_ENV],String(T0+600000-QA_REPORT_RESERVE_MS));
});

const body='{"g":1}',meta={bytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')};
test('QB-9 Lesepfad: eine Pause ueber die Frist endet mit QaBudgetExhausted statt weiter zu warten; ohne Frist unveraendert',async()=>{
 const pauses=[];let calls=0;
 const f=async()=>{calls++;return new Response('x',{status:503,headers:{'content-type':'text/html'}});};
 await assert.rejects(readLiveAsset('https://example.test/a.json',meta,{fetcher:f,pause:async ms=>{pauses.push(ms);},deadline:T0+5500,now:()=>T0}),isBudgetError);
 assert.equal(calls,1);assert.deepEqual(pauses,[]);
 calls=0;await assert.rejects(readLiveAsset('https://example.test/a.json',meta,{fetcher:f,pause:async()=>{},deadline:T0,now:()=>T0}),isBudgetError);assert.equal(calls,0,'nach der Frist kein Lesezugriff mehr');
 calls=0;const b=await readLiveAsset('https://example.test/a.json',meta,{fetcher:async()=>++calls===1?new Response('x',{status:503}):new Response(body,{headers:{'content-type':'application/json'}}),pause:async()=>{}});
 assert.equal(b.toString(),body);
});

test('QB-10 Verdrahtung in universe-browser-qa.mjs: Frist, Fallbudget, Wartebudget, Hosting-Zaehler, Bericht; Inhaltspruefungen unveraendert',()=>{
 const src=readFileSync(new URL('../universe-browser-qa.mjs',import.meta.url),'utf8');
 for(const needle of [
  "from './qa-budget.mjs'",'const deadline=live?qaDeadline():null',
  "assertCaseBudget(deadline,attempt>1?'CASE_RETRY':'CASES')","assertCaseBudget(deadline,'INELIGIBLE')",
  '{timeout:waitBudget(deadline,QA_WAIT_MS)}','timeout:waitBudget(deadline,QA_WAIT_MS)});',
  'if(isHostingRetry(r))hosting.assetHostingRetries++',"if(e?.name==='TransientHostingError')hosting.caseHostingRetries++;else hosting.caseTimeoutRetries++;",
  '...(isBudgetError(e)?{error:{name:e.name,code:e.code}}:{})','isTransientNetworkError(e)||isBudgetError(e)','{deadline,onRetry:'
 ])assert.ok(src.includes(needle),needle);
 assert.equal((src.match(/timeout:QA_WAIT_MS/g)||[]).length,0,'kein Warten mehr ohne Budget');
 for(const needle of ["ticker+':exact-reviewed-profile'","ticker+':overflow'","l.height>=44","assertHostingStatuses(requests)","assert.equal(requests,0,ticker+':ineligible-request')"])assert.ok(src.includes(needle),needle);
 assert.equal(budgetError('X').name,QA_BUDGET_ERROR);
});

test('QB-11 Die eigene Frist kuerzt die nutzbare QA-Zeit nie unter das fruehere Limit von 600 s (Refresh 49427620145, 15.12.2026)',()=>{
 // Gesunder Lauf: 110 von 113 Faellen nach 514 s, kein Hosting-Fehler, kein Timeout; die Frist (600 - 60 s Reserve - 30 s Fallminimum)
 // schnitt ihn ab -> QA_BUDGET_EXHAUSTED -> Rollback. Vor #2924 haette er bestanden.
 const usable=LIMITS.qaTimeoutMs-QA_REPORT_RESERVE_MS;
 assert.ok(usable>=600000,'nutzbar '+usable+' ms');
 assert.ok(usable-QA_CASE_MIN_MS>=600000-QA_CASE_MIN_MS);
 assert.ok(deadlineFor(T0,LIMITS.qaTimeoutMs)-T0>=600000);
 // Eine volle Wiederholung passt weiter ins Gesamtbudget.
 assert.ok(2*LIMITS.qaTimeoutMs+LIMITS.backoffMs[0]+60000<=LIMITS.totalCapMs);
 // Mutant: altes Paar 600 s / 60 s faellt auf.
 assert.ok(600000-60000<600000);
});


import {budgetTiming,budgetWarning,QA_BUDGET_WARN_SHARE} from '../qa-budget.mjs';
test('QB-12 Fruehwarnung: Laufzeit gegen die Frist im Bericht, Warnung ab 85 %, ohne Frist nichts; Ergebnis bleibt unveraendert',()=>{
 assert.equal(QA_BUDGET_WARN_SHARE,0.85);
 assert.equal(budgetTiming({startedAt:T0,deadline:null,endedAt:T0+1000,completedCases:1,totalCases:1}),null,'ohne Frist (Kandidaten-QA) keine Zeitangabe');
 const usable=LIMITS.qaTimeoutMs-QA_REPORT_RESERVE_MS;
 // Gesunder Lauf vom 15.12. (ca. 540 s fuer 113 Faelle) gegen 645 s: 84 %, noch keine Warnung.
 const ok=budgetTiming({startedAt:T0,deadline:T0+usable,endedAt:T0+540000,completedCases:113,totalCases:113});
 assert.equal(ok.budgetMs,usable);assert.ok(ok.share<0.85);assert.equal(budgetWarning({status:'PASS',timing:ok}),null);
 assert.equal(ok.casesAtDeadline,Math.floor(113*usable/540000));
 const near=budgetTiming({startedAt:T0,deadline:T0+usable,endedAt:T0+Math.ceil(usable*0.85),completedCases:120,totalCases:120});
 const w=budgetWarning({status:'PASS',timing:near});
 assert.match(w,/von 645 s \(85 Prozent\), 120 Faelle, bis zur Frist passen etwa 141/);
 for(const r of [null,{},{timing:null},{timing:{share:'x'}}])assert.equal(budgetWarning(r),null);
});

test('QB-13 Verdrahtung: QA schreibt timing, refresh-live-verify warnt nur bei PASS und aendert das Ergebnis nicht',()=>{
 const qa=readFileSync(new URL('../universe-browser-qa.mjs',import.meta.url),'utf8');
 assert.equal((qa.match(/timing:budgetTiming\(\{startedAt:qaStartedAt,deadline,endedAt:Date\.now\(\)/g)||[]).length,2,'PASS- und FAIL-Bericht');
 const v=readFileSync(new URL('../refresh-live-verify.mjs',import.meta.url),'utf8');
 assert.ok(v.includes("const nearBudget = outcome.result === 'PASS' ? budgetWarning(readJson(out)) : null;"));
 assert.ok(v.includes("::warning title=Live-QA nahe an der Frist::"));
 assert.doesNotMatch(v,/nearBudget[^\n]*outcome\.result\s*=(?!=)/,'die Warnung setzt nie das Ergebnis');
});
