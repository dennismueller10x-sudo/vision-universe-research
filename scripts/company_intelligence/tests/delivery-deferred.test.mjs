/* DELIVERY_DEFERRED (Steuerung 03.12.2026): Mismatch zwischen GOOD und Auslieferung ist im Boersenfenster mit profile-source-Marker beabsichtigt (WARNING);
   Gegenproben: ohne Marker, nach 23:30 UTC, GOOD aelter als 6 h, Marker ausserhalb des Fensters oder anderer Grund bleiben CRITICAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {applyDeferral,deliveryDeferral,inExchangeWindow,deferralDeadline,readMarker,DEFER_MAX_GOOD_AGE_HOURS,applyTaktDeferral,listRunningTakts} from '../backlog-slo.mjs';
import {buildAggregate} from '../refresh-slo-aggregate.mjs';

const T=s=>Date.parse(s);
const BUILD='2026-12-02T18:41:52.982Z',MARKER_AT='2026-12-02T18:43:38Z'; // Mittwoch, Boersenfenster (Health 20:57 am 02.12.)
const NOW_2057=T('2026-12-02T20:57:24Z');
const verdict=(o={})=>({status:'CRITICAL',exitCode:1,refreshSLO:'WARNING',buildSLO:'HEALTHY',publicationSLO:'CRITICAL',freezeSLO:'HEALTHY',productionState:'MISMATCH',productionReason:'DELIVERY_GENERATION_OR_SCOPE_MISMATCH',
 lastSuccessfulConsumerBuild:BUILD,consumerBuildAgeHours:2.3,...o});
const marker=(o={})=>({schema:1,purpose:'x',reason:'profile-source',runId:'46930893739',at:MARKER_AT,...o});

test('DD-1 Mismatch im Boersenfenster mit profile-source-Marker, GOOD juenger als 6 h, vor 23:30 UTC: WARNING statt CRITICAL',()=>{
 const v=applyDeferral(verdict(),marker(),NOW_2057);
 assert.equal(v.publicationSLO,'WARNING');assert.equal(v.status,'WARNING');assert.equal(v.exitCode,0);
 assert.deepEqual([v.deliveryDeferred.state,v.deliveryDeferred.deadline,v.deliveryDeferred.markerAt],['DELIVERY_DEFERRED','2026-12-02T23:30:00.000Z','2026-12-02T18:43:38.000Z']);
 assert.equal(v.productionState,'MISMATCH','der Befund bleibt sichtbar');
});
test('DD-2 Gegenprobe: ab 23:30 UTC wieder CRITICAL, auch wenn GOOD juenger als 6 h ist',()=>{
 const late=T('2026-12-02T23:30:01Z');
 assert.equal(applyDeferral(verdict({consumerBuildAgeHours:4.8}),marker(),late).status,'CRITICAL');
 assert.equal(applyDeferral(verdict(),marker(),T('2026-12-02T23:30:00Z')).status,'WARNING','genau 23:30 gilt noch');
 assert.equal(deferralDeadline(MARKER_AT),T('2026-12-02T23:30:00Z'));
});
test('DD-3 Gegenprobe: ein Mismatch ohne Marker bleibt CRITICAL',()=>{
 assert.equal(applyDeferral(verdict(),null,NOW_2057).status,'CRITICAL');
 assert.equal(applyDeferral(verdict(),{},NOW_2057).status,'CRITICAL');
 assert.equal(applyDeferral(verdict(),marker({reason:'refresh'}),NOW_2057).status,'CRITICAL','Takt-Marker begruendet keinen Aufschub');
 assert.equal(applyDeferral(verdict(),marker({schema:2}),NOW_2057).status,'CRITICAL');
});
test('DD-4 Gegenproben: Marker ausserhalb des Fensters, zu alt/zu neu zum Bau, GOOD aelter als 6 h',()=>{
 assert.equal(applyDeferral(verdict(),marker({at:'2026-12-02T12:20:00Z'}),NOW_2057).status,'CRITICAL','vor 13:30 UTC kein Aufschub');
 assert.equal(applyDeferral(verdict(),marker({at:'2026-12-02T21:45:00Z'}),T('2026-12-02T22:00:00Z')).status,'CRITICAL','nach dem Sammelrelease');
 assert.equal(applyDeferral(verdict(),marker({at:'2026-12-05T18:43:00Z'}),T('2026-12-05T20:00:00Z')).status,'CRITICAL','Samstag, kein Boersenfenster und anderer Bau');
 assert.equal(applyDeferral(verdict(),marker({at:'2026-12-02T17:00:00Z'}),NOW_2057).status,'CRITICAL','Marker gehoert nicht zu dieser Generation (zu frueh)');
 assert.equal(applyDeferral(verdict(),marker({at:'2026-12-02T20:30:00Z'}),NOW_2057).status,'CRITICAL','Marker gehoert nicht zu dieser Generation (zu spaet)');
 assert.equal(applyDeferral(verdict({consumerBuildAgeHours:DEFER_MAX_GOOD_AGE_HOURS+0.1}),marker(),NOW_2057).status,'CRITICAL');
 assert.equal(applyDeferral(verdict({consumerBuildAgeHours:6}),marker(),NOW_2057).status,'WARNING','genau 6 h gilt noch');
 assert.equal(applyDeferral(verdict(),marker(),T('2026-12-02T18:00:00Z')).status,'CRITICAL','Marker liegt in der Zukunft');
});
test('DD-5 nur der Mismatch wird beruehrt: andere Ursachen und andere CRITICAL-Teilurteile bleiben',()=>{
 assert.equal(applyDeferral(verdict({productionState:'VERIFIED'}),marker(),NOW_2057).status,'CRITICAL');
 assert.equal(applyDeferral(verdict({productionReason:'DELIVERY_ABSENT'}),marker(),NOW_2057).status,'CRITICAL');
 assert.equal(applyDeferral(verdict({publicationSLO:'WARNING',status:'WARNING',exitCode:0}),marker(),NOW_2057).deliveryDeferred,undefined);
 const other=applyDeferral(verdict({freezeSLO:'CRITICAL'}),marker(),NOW_2057);
 assert.equal(other.publicationSLO,'WARNING');assert.equal(other.status,'CRITICAL','ein anderes CRITICAL-Teilurteil haelt das Gesamturteil');assert.equal(other.exitCode,1);
 const same=verdict();assert.equal(applyDeferral(same,null,NOW_2057),same,'kein Marker: unveraendertes Objekt');
});
test('DD-6 Boersenfenster Mo-Fr 13:30-21:30 UTC',()=>{
 for(const [t,w] of [['2026-12-02T13:29:59Z',false],['2026-12-02T13:30:00Z',true],['2026-12-02T21:29:59Z',true],['2026-12-02T21:30:00Z',false],['2026-12-05T15:00:00Z',false],['2026-12-06T15:00:00Z',false],['2026-12-07T15:00:00Z',true]])assert.equal(inExchangeWindow(t),w,t);
 assert.equal(inExchangeWindow('kaputt'),false);
});
test('DD-7 Aggregat traegt den Aufschub; Marker lesen scheitert still; Verdrahtung im CLI',()=>{
 const v=applyDeferral(verdict({reportAsOf:'2026-12-02T20:00:00Z'}),marker(),NOW_2057);
 const agg=buildAggregate(v,null,new Date(NOW_2057));
 assert.deepEqual([agg.deliveryDeferred.state,agg.deliveryDeferred.deadline],['DELIVERY_DEFERRED','2026-12-02T23:30:00.000Z']);
 assert.equal(buildAggregate(verdict(),null,new Date(NOW_2057)).deliveryDeferred,null);
 assert.equal(readMarker('o/r',()=>{throw Error('404');}),null);
 const body=Buffer.from(JSON.stringify(marker())).toString('base64');
 assert.equal(readMarker('o/r',()=>Buffer.from(JSON.stringify({content:body}))).reason,'profile-source');
 const src=readFileSync(fileURLToPath(new URL('../backlog-slo.mjs',import.meta.url)),'utf8');
 assert.match(src,/applyDeferral\(final,marker\)/);assert.match(src,/applyTaktDeferral\(final,marker,/);
 assert.doesNotMatch(applyDeferral.toString()+deliveryDeferral.toString(),/writeFile|execFile|rollback|disable|workflow run/,'die Entscheidung ist rein und ohne Schreibzugriff');
});

/* --- Takt-Lauf selbst (enge Regel, Steuerung 03.12.2026): 12:57 am 02.12., GOOD 12:48, Pages-Deploy ~13:10, Takt 12:10 lief bis 13:11 --- */
const TB='2026-12-02T12:48:26.417Z',NOW_1257=T('2026-12-02T12:57:23Z');
const taktV=(o={})=>verdict({lastSuccessfulConsumerBuild:TB,consumerBuildAgeHours:0.1,...o});
const taktMarker=(o={})=>({schema:1,reason:'refresh',runId:'46878390743',at:'2026-12-02T12:51:00Z',...o});
const running=(o={})=>[{created_at:'2026-12-02T12:10:10Z',status:'in_progress',...o}];

test('DT-1 Takt-Marker juenger als 45 min zur GOOD-Generation: WARNING; aelter: CRITICAL',()=>{
 const v=applyTaktDeferral(taktV(),taktMarker(),[],NOW_1257);
 assert.deepEqual([v.publicationSLO,v.status,v.exitCode,v.deliveryDeferred.basis],['WARNING','WARNING',0,'TAKT_MARKER']);
 assert.equal(applyTaktDeferral(taktV(),taktMarker(),[],T('2026-12-02T13:36:01Z')).status,'CRITICAL','Marker 45 min alt');
 assert.equal(applyTaktDeferral(taktV(),taktMarker(),[],T('2026-12-02T13:35:59Z')).status,'WARNING','knapp unter 45 min');
});
test('DT-2 Takt-Lauf laeuft noch (auf main, seit hoechstens 3 h, GOOD aus diesem Lauf): WARNING; sonst CRITICAL',()=>{
 const v=applyTaktDeferral(taktV(),null,running(),NOW_1257);
 assert.deepEqual([v.status,v.deliveryDeferred.basis],['WARNING','TAKT_RUN_IN_PROGRESS']);
 assert.equal(applyTaktDeferral(taktV(),null,running({created_at:'2026-12-02T09:50:00Z'}),NOW_1257).status,'CRITICAL','Lauf haengt laenger als 3 h');
 assert.equal(applyTaktDeferral(taktV(),null,running({status:'completed'}),NOW_1257).status,'CRITICAL','Lauf ist fertig');
 assert.equal(applyTaktDeferral(taktV(),null,running({created_at:'2026-12-02T12:55:00Z'}),NOW_1257).status,'CRITICAL','GOOD stammt nicht aus diesem Lauf (frueher gebaut)');
 assert.equal(applyTaktDeferral(taktV(),null,[],NOW_1257).status,'CRITICAL','kein Lauf, kein Marker');
});
test('DT-3 Gegenproben: GOOD aelter als 2,5 h, falscher Grund/Schema, Marker passt nicht zum Bau, andere Ursachen',()=>{
 assert.equal(applyTaktDeferral(taktV({consumerBuildAgeHours:2.6}),taktMarker(),running(),NOW_1257).status,'CRITICAL');
 assert.equal(applyTaktDeferral(taktV({consumerBuildAgeHours:2.5}),taktMarker(),[],NOW_1257).status,'WARNING','genau 2,5 h gilt noch');
 assert.equal(applyTaktDeferral(taktV(),taktMarker({reason:'profile-source'}),[],NOW_1257).status,'CRITICAL','profile-source-Marker faellt unter die andere Regel');
 assert.equal(applyTaktDeferral(taktV(),taktMarker({schema:2}),[],NOW_1257).status,'CRITICAL');
 assert.equal(applyTaktDeferral(taktV(),taktMarker({at:'2026-12-02T12:30:00Z'}),[],NOW_1257).status,'CRITICAL','Marker vor dem Bau');
 assert.equal(applyTaktDeferral(taktV(),taktMarker({at:'2026-12-02T14:30:00Z'}),[],T('2026-12-02T14:40:00Z')).status,'CRITICAL','Marker lange nach dem Bau');
 assert.equal(applyTaktDeferral(taktV({productionState:'VERIFIED'}),taktMarker(),running(),NOW_1257).status,'CRITICAL');
 assert.equal(applyTaktDeferral(taktV({productionReason:'DELIVERY_ABSENT'}),taktMarker(),running(),NOW_1257).status,'CRITICAL');
 const other=applyTaktDeferral(taktV({freezeSLO:'CRITICAL'}),taktMarker(),[],NOW_1257);
 assert.equal(other.publicationSLO,'WARNING');assert.equal(other.status,'CRITICAL');assert.equal(other.exitCode,1);
 const same=taktV();assert.equal(applyTaktDeferral(same,null,[],NOW_1257),same);
});
test('DT-4 Laufliste lesen: Fehler liefern nichts (streng); nur laufende Laeufe von main',()=>{
 assert.deepEqual(listRunningTakts('o/r',()=>{throw Error('x');}),[]);
 const calls=[];const r=listRunningTakts('o/r',p=>{calls.push(p);return Buffer.from(JSON.stringify({workflow_runs:[{created_at:'2026-12-02T12:10:10Z',status:'in_progress',id:1,secret:'x'}]}));});
 assert.deepEqual(r,[{created_at:'2026-12-02T12:10:10Z',status:'in_progress'}]);
 assert.match(calls[0],/company-intelligence-refresh\.yml\/runs\?branch=main&status=in_progress/);
});
