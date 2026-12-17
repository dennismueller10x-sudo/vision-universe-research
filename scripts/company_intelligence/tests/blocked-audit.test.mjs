/* Taeglicher Quellenregister-Audit im Takt 03 UTC (Steuerung 29.11.2026): Takterkennung (auch Wochenende), Gueltigkeit, "nicht erhoben", Workflow-Vertrag. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {isAuditTakt,buildBlocked,validBlocked,pickCoverage,COVERAGE_KEYS,BLOCKED_MAX_AGE_HOURS,AUDIT_HOUR_UTC} from '../blocked-audit.mjs';
import {availableBacklog,applyBlocked,pickBlocked,applyBacklog} from '../backlog-slo.mjs';
import {buildAggregate} from '../refresh-slo-aggregate.mjs';

const at=(iso)=>Math.floor(Date.parse(iso)/1000);
const NOW=Date.parse('2026-11-29T08:57:00Z');

test('BA-1 Takterkennung: nur der Takt, dessen Job 03:00 bis 03:59 UTC startet; werktags 03:10, am Wochenende 03:17; nie Handstart oder Verifikation',()=>{
 // Werktag (Mo 30.11.): Takt 03:10, die anderen Takte nicht
 assert.equal(isAuditTakt({zeitplan:'10 3 * * 1-5',startedAt:at('2026-11-30T03:10:30Z')}),true);
 for(const [z,t] of [['17 0 * * 1-5','2026-11-30T00:17:20Z'],['5 5 * * 1-5','2026-11-30T05:05:20Z'],['0 7 * * 1-5','2026-11-30T07:00:20Z'],['35 9 * * 1-5','2026-11-30T09:35:20Z'],['10 12 * * 1-5','2026-11-30T12:10:20Z'],['40 20 * * 1-5','2026-11-30T20:40:20Z']])
  assert.equal(isAuditTakt({zeitplan:z,startedAt:at(t)}),false,z);
 // Wochenende (Sa 28.11., So 29.11.): Raster 17 */3, nur 03:17
 for(const day of ['2026-11-28','2026-11-29'])for(const h of [0,3,6,9,12,15,18,21])
  assert.equal(isAuditTakt({zeitplan:'17 */3 * * 0,6',startedAt:at(`${day}T${String(h).padStart(2,'0')}:17:20Z`)}),h===3,day+' '+h);
 // Verzoegerter Start (Warteschlange) bis 03:59 zaehlt, 04:00 nicht
 assert.equal(isAuditTakt({zeitplan:'17 */3 * * 0,6',startedAt:at('2026-11-29T03:59:59Z')}),true);
 assert.equal(isAuditTakt({zeitplan:'17 */3 * * 0,6',startedAt:at('2026-11-29T04:00:00Z')}),false);
 // Handstart (kein zeitplan), Verifikation, ungueltige Zeit
 assert.equal(isAuditTakt({zeitplan:'',startedAt:at('2026-11-29T03:30:00Z')}),false);
 assert.equal(isAuditTakt({zeitplan:undefined,startedAt:at('2026-11-29T03:30:00Z')}),false);
 assert.equal(isAuditTakt({zeitplan:'17 */3 * * 0,6',startedAt:at('2026-11-29T03:30:00Z'),verification:'true'}),false);
 for(const bad of [undefined,'',0,-1,'x'])assert.equal(isAuditTakt({zeitplan:'17 */3 * * 0,6',startedAt:bad}),false);
 assert.equal(AUDIT_HOUR_UTC,3);
});

test('BA-2 aus schedule.json: an jedem Tag (Werktag und Wochenende) startet genau ein Refresh-Takt in der Stunde 03, also genau ein Audit',()=>{
 const sched=JSON.parse(readFileSync(resolve('core/registry/schedule.json'),'utf8'));
 const entries=(sched.entries||sched.schedules||[]).filter(e=>e.workflow==='company-intelligence-refresh.yml');
 assert.ok(entries.length>=8);
 // Stundenfeld: Liste, */n und a-b/n (Wochenende seit 14.12.2026 '17 0-18/3' plus '40 20').
 const hours=f=>f.split(',').flatMap(p=>{const m=/^(\*|(\d+)-(\d+))\/(\d+)$/.exec(p);if(!m)return [Number(p)];const a=m[1]==='*'?0:Number(m[2]),b=m[1]==='*'?23:Number(m[3]);return Array.from({length:b-a+1},(_,i)=>a+i).filter(h=>(h-a)%Number(m[4])===0);});
 const dows=f=>f.split(',').flatMap(p=>p.includes('-')?Array.from({length:Number(p.split('-')[1])-Number(p.split('-')[0])+1},(_,i)=>Number(p.split('-')[0])+i):[Number(p)]);
 for(const dow of [0,1,2,3,4,5,6]){
  const fires=entries.filter(e=>{const [, , , , d]=e.cron.split(' ');return dows(d).includes(dow);}).flatMap(e=>hours(e.cron.split(' ')[1]).map(h=>({zeitplan:e.cron,h})));
  const audits=fires.filter(f=>isAuditTakt({zeitplan:f.zeitplan,startedAt:at(`2026-11-2${(dow+1)%7+2}T${String(f.h).padStart(2,'0')}:20:00Z`)}));
  assert.equal(audits.length,1,'Wochentag '+dow+': '+JSON.stringify(audits));
  assert.equal(audits[0].h,3);
 }
});

test('BA-3 Datei: buildBlocked aus dem Audit, validBlocked nur gueltig, aktuell (36 h) und ohne Zukunft',()=>{
 const audit={blockedByOperator:{sources:640,activeApprovedSources:5357,share:0.1195,basis:'ROBOTS_TXT_HTTP_403_OR_401'}};
 const v=buildBlocked(audit,new Date('2026-11-29T03:20:00Z'));
 assert.deepEqual(v,{schema:1,asOf:'2026-11-29T03:20:00.000Z',sources:640,activeApprovedSources:5357,share:0.1195,basis:'ROBOTS_TXT_HTTP_403_OR_401'});
 for(const bad of [null,{},{blockedByOperator:null},{blockedByOperator:{sources:1}},{blockedByOperator:{sources:1,activeApprovedSources:0}}])assert.equal(buildBlocked(bad),null);
 assert.equal(validBlocked(v,Date.parse('2026-11-29T20:00:00Z')),true);
 assert.equal(validBlocked(v,Date.parse('2026-11-29T03:20:00Z')+BLOCKED_MAX_AGE_HOURS*3600000),true);
 assert.equal(validBlocked(v,Date.parse('2026-11-29T03:20:00Z')+BLOCKED_MAX_AGE_HOURS*3600000+1),false,'aelter als 36 h');
 assert.equal(validBlocked(v,Date.parse('2026-11-29T03:00:00Z')),false,'aus der Zukunft');
 for(const bad of [null,undefined,{},{...v,schema:2},{...v,asOf:'x'},{...v,share:null}])assert.equal(validBlocked(bad,NOW),false);
});

const verdict=(o={})=>({status:'WARNING',refreshBasis:'BACKLOG_RATIO_FULL_SCOPE',refreshSLO:'WARNING',backlogSLO:'WARNING',backlogRatio:0.247,dueOverSevenDays:1306,eligibleSources:5296,reportAsOf:'2026-11-29T06:22:20Z',...o});
const blocked=(share,asOf='2026-11-29T03:20:00Z')=>({schema:1,asOf,sources:Math.round(share*5357),activeApprovedSources:5357,share,basis:'ROBOTS_TXT_HTTP_403_OR_401'});

test('BA-4 applyBlocked: gueltiger Tageswert wird uebernommen, sonst "nicht erhoben"; Verifikations-Audit hat Vorrang; nie CRITICAL, HEALTHY wird nur bei ueber 15 % WARNING',()=>{
 let o=applyBlocked(verdict(),blocked(0.1195),NOW);
 assert.equal(o.blockedByOperatorState,'MEASURED');assert.equal(o.blockedByOperator.share,0.1195);assert.equal(o.blockedByOperatorSLO,'HEALTHY');assert.equal(o.blockedByOperatorAsOf,'2026-11-29T03:20:00Z');assert.equal(o.status,'WARNING');
 o=applyBlocked(verdict({status:'HEALTHY'}),blocked(0.16),NOW);
 assert.equal(o.blockedByOperatorSLO,'WARNING');assert.equal(o.status,'WARNING','HEALTHY wird WARNING');
 o=applyBlocked(verdict({status:'CRITICAL',exitCode:1}),blocked(0.3),NOW);
 assert.equal(o.status,'CRITICAL','CRITICAL bleibt, nie angehoben oder gesenkt');assert.equal(o.exitCode,1);
 // nicht erhoben: fehlt, zu alt, ungueltig
 for(const b of [null,blocked(0.1,'2026-11-27T00:00:00Z'),{schema:1}]){
  o=applyBlocked(verdict(),b,NOW);assert.equal(o.blockedByOperatorState,'NOT_MEASURED');assert.equal(o.blockedByOperator,undefined);assert.equal(o.status,'WARNING');
 }
 // Audit im selben Bericht (Verifikation) bleibt
 const own=verdict({blockedByOperator:{sources:1,activeApprovedSources:10,share:0.1,basis:'X'},blockedByOperatorSLO:'HEALTHY'});
 assert.equal(applyBlocked(own,blocked(0.5),NOW),own);
 // ohne Vollumfang-Urteil: unveraendert
 const strict={status:'CRITICAL',refreshSLO:'CRITICAL'};assert.equal(applyBlocked(strict,blocked(0.5),NOW),strict);
 assert.equal(applyBlocked(null,blocked(0.5),NOW),null);
});

test('BA-5 pickBlocked: juengster gueltiger Tageswert aus Produktionsartefakten auf main, Fremdherkunft, abgelaufene und Verifikation zaehlen nicht, Lesefehler uebersprungen',()=>{
 const art=(id,created,over={})=>({id,name:'company-intelligence-refresh-health-'+id,created_at:created,expired:false,workflow_run:{head_branch:'main',head_repository_id:1,repository_id:1},...over});
 const files={1:blocked(0.11,'2026-11-27T03:20:00Z'),2:blocked(0.12,'2026-11-29T03:20:00Z'),3:null,4:blocked(0.9,'2026-11-29T03:21:00Z'),5:blocked(0.8,'2026-11-29T03:22:00Z'),6:blocked(0.7,'2026-11-29T03:23:00Z')};
 const list=[art(1,'2026-11-28T03:30:00Z'),art(2,'2026-11-29T03:30:00Z'),art(3,'2026-11-29T06:30:00Z'),
  art(4,'2026-11-29T05:00:00Z',{workflow_run:{head_branch:'x',head_repository_id:1,repository_id:1}}),art(5,'2026-11-29T05:30:00Z',{expired:true}),art(6,'2026-11-29T06:00:00Z',{name:'ci-refresh-mode-6'})];
 const read=a=>{if(a.id===3)throw new Error('kaputt');return files[a.id];};
 assert.equal(pickBlocked(list,read,NOW).share,0.12);
 assert.equal(pickBlocked([],read,NOW),null);assert.equal(pickBlocked(null,read,NOW),null);
 assert.equal(pickBlocked([art(1,'2026-11-28T03:30:00Z')],read,NOW),null,'zu alt (ueber 36 h)');
});

test('BA-6 Aggregat traegt Zustand und Stand; applyBacklog setzt nichts selbst',()=>{
 const a=buildAggregate(applyBlocked(verdict(),blocked(0.1195),NOW),null,new Date(NOW));
 assert.equal(a.blockedByOperatorState,'MEASURED');assert.equal(a.blockedByOperatorAsOf,'2026-11-29T03:20:00Z');assert.equal(a.blockedByOperator.share,0.1195);
 const n=buildAggregate(applyBlocked(verdict(),null,NOW),null,new Date(NOW));
 assert.equal(n.blockedByOperatorState,'NOT_MEASURED');assert.equal(n.blockedByOperator,null);assert.equal(n.blockedByOperatorAsOf,null);
 const old=buildAggregate(verdict(),null,new Date(NOW));assert.equal(old.blockedByOperatorState,null);
 const out=applyBacklog({status:'HEALTHY',refreshSLO:'HEALTHY',buildSLO:'HEALTHY',publicationSLO:'HEALTHY'},{verification:false,scope:'PER_ISSUER_ELIGIBILITY',cohortIssuers:5016,eligibleSources:5324,asOf:new Date(NOW).toISOString(),scheduler:{dueOverSevenDays:1000},health:{}},NOW);
 assert.equal(out.blockedByOperatorState,undefined);
 const js=readFileSync(resolve('status/status.js'),'utf8');assert.match(js,/NOT_MEASURED/);assert.match(js,/nicht erhoben/);
});

test('BA-7 Workflow-Vertrag: eigener Schritt nach dem Refresh, nie rot, 5 min, nur --registry-only, Eingaben ueber env, Datei im Gesundheitsartefakt, Belegdatei und Refresh-Optionen unveraendert',()=>{
 const w=readFileSync(resolve('.github/workflows/company-intelligence-refresh.yml'),'utf8');
 const i=w.indexOf('- name: Source registry audit'),main=w.indexOf('node scripts/company_intelligence/refresh-run.mjs --temporary'),pages=w.indexOf('- name: Deploy existing Pages pipeline');
 assert.ok(main>0&&i>main&&i<pages,'nach dem Refresh-Schritt, vor der Auslieferung');
 const step=w.slice(i,pages);
 assert.match(step,/id: registry_audit/);assert.match(step,/continue-on-error: true/);assert.match(step,/timeout-minutes: 5/);
 assert.match(step,/if: \$\{\{ !cancelled\(\) && inputs\.verification != true && inputs\.zeitplan != '' \}\}/);
 assert.match(step,/ZEITPLAN: \$\{\{ inputs\.zeitplan \}\}/);assert.doesNotMatch(step.split('run: |')[1],/\$\{\{/,'keine Ausdruecke im Shell-Text');
 assert.match(step,/source_registry_audit\.py[\s\S]*--registry-only/);assert.doesNotMatch(step,/--eligibility|refresh-run\.mjs/);
 assert.match(step,/timeout 240 python3/);assert.match(step,/blocked-audit\.mjs decide/);assert.match(step,/blocked-audit\.mjs write/);
 assert.match(w,/ci-refresh\/blocked-by-operator\.json\n\s+retention-days: 14/,'Datei im Gesundheitsartefakt');
 // Der Refresh-Schritt selbst hat weiter --source-audit nur in der Verifikation (release-health.test.mjs) und keine Zeitplan-Weiche
 assert.match(w,/UNIVERSE" = true \] && \[ "\$VERIFICATION" = true \]; then options\+=\(--universe --source-audit\)/);
 const refreshStep=w.slice(main-900,main+200);assert.doesNotMatch(refreshStep,/registry-only|blocked-audit/);
});

test('BA-8 Abdeckung der blockierten Emittenten: nur die Zahlen aus dem Audit gelangen in die Datei, sonst nichts',()=>{
 const cov={issuersWithAllowedSources:5000,issuersWithBlockedSource:700,blockedIssuersWithOtherCurrentSource:400,blockedIssuersAllSourcesBlocked:250,blockedIssuersWithoutCurrentSource:300,
  withoutCurrentSourceWithCik:290,withoutCurrentSourceCoveredBySecLane:250,withoutAnyCurrentCoverage:50,basis:'CURRENT_SOURCE=NOT_BLOCKED_AND_SUCCESS_WITHIN_7D;SEC_LANE=LAST_ATTEMPT_WITHIN_7D',sourceUrls:['https://x.example'],companyId:'iss_1'};
 const audit={blockedByOperator:{sources:640,activeApprovedSources:5357,basis:'X'},issuerCoverage:cov};
 const v=buildBlocked(audit,new Date('2026-11-30T03:20:00Z'));
 assert.deepEqual(Object.keys(v.issuerCoverage),[...COVERAGE_KEYS,'basis']);
 assert.equal(v.issuerCoverage.withoutAnyCurrentCoverage,50);
 assert.ok(!/https?:|iss_|sourceUrls|companyId/.test(JSON.stringify(v)),'keine Quellen- oder Emittentenbezuege');
 assert.equal(validBlocked(v,Date.parse('2026-11-30T05:00:00Z')),true);
 // ohne oder mit unvollstaendiger Abdeckung bleibt die Datei wie vorher
 assert.equal(buildBlocked({blockedByOperator:audit.blockedByOperator},new Date('2026-11-30T03:20:00Z')).issuerCoverage,undefined);
 assert.equal(pickCoverage({...cov,withoutAnyCurrentCoverage:null}),null);assert.equal(pickCoverage(null),null);
});

/* --- "Gesund" misst den abrufbaren Teil, der blockierte steht daneben (Steuerung 01.12.2026) --- */
const NOW8=Date.parse('2026-12-01T05:00:00Z');
const fullReport=(over,total=5324)=>({verification:false,scope:'PER_ISSUER_ELIGIBILITY',cohortIssuers:5016,eligibleSources:total,asOf:new Date(NOW8).toISOString(),scheduler:{dueOverSevenDays:over},health:{lastSuccessfulNewsRefresh:new Date(NOW8-3600e3).toISOString(),lastSuccessfulSecRefresh:new Date(NOW8-3600e3).toISOString()}});
const blockedDay=(o={})=>({schema:1,asOf:new Date(NOW8-3600e3).toISOString(),sources:929,activeApprovedSources:5357,share:0.1734,basis:'X',overdueSevenDays:700,...o});
const baseVerdict=()=>({status:'WARNING',refreshSLO:'WARNING',buildSLO:'HEALTHY',publicationSLO:'HEALTHY'});

test('BA-9 abrufbarer Rueckstand: blockierte, laenger als 7 Tage faellige Quellen werden aus Zaehler und Nenner genommen, die rohe Quote bleibt sichtbar',()=>{
 const a=availableBacklog(fullReport(1191),blockedDay(),NOW8);
 assert.deepEqual([a.over,a.total,a.blockedOver,a.blockedSources],[491,4395,700,929]);
 const v=applyBacklog(baseVerdict(),fullReport(1191),NOW8,blockedDay());
 assert.equal(v.backlogBasis,'AVAILABLE_SOURCES_EXCL_BLOCKED_BY_OPERATOR');
 assert.equal(v.backlogRatio,Math.round(491/4395*1000)/1000);assert.equal(v.backlogRatioRaw,Math.round(1191/5324*1000)/1000,'nichts versteckt: rohe Quote bleibt');
 assert.deepEqual([v.dueOverSevenDaysAvailable,v.eligibleSourcesAvailable,v.dueOverSevenDaysBlocked,v.dueOverSevenDays,v.eligibleSources],[491,4395,700,1191,5324]);
 assert.equal(v.backlogSLO,'WARNING');
 // gleiche Lage ohne Tageswert: rohe Quote wie bisher
 const raw=applyBacklog(baseVerdict(),fullReport(1191),NOW8,null);
 assert.equal(raw.backlogBasis,'ALL_ELIGIBLE_SOURCES');assert.equal(raw.backlogRatio,raw.backlogRatioRaw);
});
test('BA-10 abrufbar: nur mit gueltigem, aktuellem Tageswert samt Feld; sonst streng wie bisher',()=>{
 const r=fullReport(1191);
 assert.equal(availableBacklog(r,blockedDay({overdueSevenDays:undefined}),NOW8),null,'Feld fehlt (alter Tageswert)');
 assert.equal(availableBacklog(r,blockedDay({asOf:new Date(NOW8-40*3600e3).toISOString()}),NOW8),null,'aelter als 36 h');
 assert.equal(availableBacklog(r,null,NOW8),null);
 assert.equal(availableBacklog(fullReport(100),blockedDay({overdueSevenDays:700}),NOW8).over,0,'nie negativ');
 assert.equal(availableBacklog(fullReport(1191,900),blockedDay({sources:929}),NOW8),null,'Nenner nie <= 0');
 // Schwelle: abrufbar unter 10 % ist HEALTHY, auch wenn die rohe Quote 22 % betraegt
 const ok=applyBacklog(baseVerdict(),fullReport(1191),NOW8,blockedDay({overdueSevenDays:900}));
 assert.equal(ok.backlogSLO,'HEALTHY');assert.ok(ok.backlogRatioRaw>0.2);
});
test('BA-11 Alarm ueber 15 % blockiert bleibt, Aggregat und Verlauf tragen beide Zahlen',()=>{
 const v=applyBlocked(applyBacklog({...baseVerdict(),status:'HEALTHY',refreshSLO:'HEALTHY'},fullReport(500),NOW8,blockedDay({sources:1000,share:0.19,overdueSevenDays:450})),blockedDay({sources:1000,share:0.19,overdueSevenDays:450}),NOW8);
 assert.equal(v.blockedByOperatorSLO,'WARNING');assert.equal(v.status,'WARNING');assert.equal(v.blockedByOperator.overdueSevenDays,450);
 const agg=buildAggregate({...v,reportAsOf:'2026-12-01T05:00:00Z'},null,new Date(NOW8));
 assert.equal(agg.backlogBasis,'AVAILABLE_SOURCES_EXCL_BLOCKED_BY_OPERATOR');assert.equal(agg.dueOverSevenDaysBlocked,450);assert.equal(agg.blockedByOperator.overdueSevenDays,450);
 const h=agg.history.at(-1);assert.deepEqual([h.dueOverSevenDaysAvailable,h.dueOverSevenDaysBlocked,h.blockedByOperatorSources,h.blockedByOperatorOverdue],[50,450,1000,450]);
 assert.ok(Number.isFinite(h.backlogRatioRaw));
 // buildBlocked uebernimmt das Feld nur, wenn es plausibel ist
 const audit={blockedByOperator:{sources:929,activeApprovedSources:5357,overdueSevenDays:700}};
 assert.equal(buildBlocked(audit,new Date(NOW8)).overdueSevenDays,700);
 assert.equal(buildBlocked({blockedByOperator:{...audit.blockedByOperator,overdueSevenDays:5000}},new Date(NOW8)).overdueSevenDays,undefined,'mehr als blockierte Quellen: verworfen');
 assert.equal(buildBlocked({blockedByOperator:{sources:929,activeApprovedSources:5357}},new Date(NOW8)).overdueSevenDays,undefined);
});

test('BA-12 28-Tage-Ruhe wird getrennt ausgewiesen und nicht aus der Blockzahl oder der Abdeckung herausgerechnet (Steuerung 03.12.2026)',()=>{
 const audit={blockedByOperator:{sources:1168,activeApprovedSources:5357,overdueSevenDays:73,longRestSources:410},issuerCoverage:null};
 const b=buildBlocked(audit,new Date(NOW8));
 assert.equal(b.longRestSources,410);assert.equal(b.sources,1168,'blockierte Quellen bleiben vollstaendig gezaehlt');
 assert.equal(buildBlocked({blockedByOperator:{...audit.blockedByOperator,longRestSources:5000}},new Date(NOW8)).longRestSources,undefined,'mehr als blockierte Quellen: verworfen');
 assert.equal(buildBlocked({blockedByOperator:{sources:1168,activeApprovedSources:5357}},new Date(NOW8)).longRestSources,undefined);
 const v=applyBlocked(applyBacklog(baseVerdict(),fullReport(806),NOW8,blockedDay({longRestSources:410})),blockedDay({longRestSources:410}),NOW8);
 assert.equal(v.blockedByOperator.longRestSources,410);
 // der abrufbare Rueckstand rechnet nur die ueberfaelligen Blockierten heraus, nicht die ruhenden: Nenner und Zaehler wie in BA-9
 assert.equal(v.backlogBasis,'AVAILABLE_SOURCES_EXCL_BLOCKED_BY_OPERATOR');
 const agg=buildAggregate({...v,reportAsOf:'2026-12-03T05:00:00Z'},null,new Date(NOW8));
 assert.equal(agg.blockedByOperator.longRestSources,410);assert.equal(agg.history.at(-1).blockedByOperatorLongRest,410);
 assert.equal(agg.blockedByOperator.sources,v.blockedByOperator.sources,'Blockzahl unveraendert, die Ruhe ist nur eine Teilmenge');
});
