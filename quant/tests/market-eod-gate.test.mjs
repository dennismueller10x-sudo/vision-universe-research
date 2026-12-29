import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url),Gate=require('../engines/market-eod-gate.js');
const calendar=JSON.parse(readFileSync(new URL('../config/market-calendar.json',import.meta.url)));
test('completed session respects regular close, weekend, holiday and early close',()=>{
 for(const [now,expected] of [
  ['2026-09-08T19:59:59Z','2026-09-04'], // Labor Day Monday
  ['2026-09-08T20:00:00Z','2026-09-08'],
  ['2026-09-12T15:00:00Z','2026-09-11'],
  ['2026-11-27T17:59:59Z','2026-11-25'],
  ['2026-11-27T18:00:00Z','2026-11-27']
 ]){const result=Gate.latestClosedSession(now,calendar);assert.equal(result.date,expected,now);assert.equal(result.providerFinality,'NOT_CERTIFIED');}
});
test('unknown calendar coverage cannot certify a session',()=>{
 assert.equal(Gate.latestClosedSession('2030-01-01T22:00:00Z',calendar).reason,'CALENDAR_UNAVAILABLE');
 assert.equal(Gate.latestClosedSession('2026-09-09T22:00:00Z',null).state,'BLOCKED');
});
test('strict continuation forbids implicit backfill and open-session stored data',()=>{
 const session={state:'AVAILABLE',date:'2026-09-09'};
 for(const d of [null,'invalid','2026-02-30'])assert.equal(Gate.plan(d,session,calendar).reason,'HISTORY_RESTORE_REQUIRED');
 assert.equal(Gate.plan('2026-09-10',session,calendar).reason,'STORED_SESSION_NOT_FINAL');
 assert.equal(Gate.plan('2026-09-09',session,calendar).state,'CURRENT');
 assert.deepEqual(Gate.plan('2026-09-08',session,calendar),{state:'FETCH',from:'2026-09-09',through:'2026-09-09',expectedDates:['2026-09-09']});
});
test('partial provider response remains retryable; action events require reconciliation',()=>{
 const plan={from:'2026-09-08',through:'2026-09-09',expectedDates:['2026-09-08','2026-09-09']};
 assert.equal(Gate.reconcile([],plan).complete,false);
 assert.equal(Gate.reconcile([{date:'2026-09-08',splitFactor:1,dividend:0}],plan).complete,false);
 assert.equal(Gate.reconcile(['2026-09-08','2026-09-09'].map(date=>({date,splitFactor:1,dividend:0})),plan).complete,true);
 for(const action of [{splitFactor:2},{dividend:0.5}])assert.equal(Gate.reconcile([{date:'2026-09-09',splitFactor:1,dividend:0,...action}],plan).reason,'CORPORATE_ACTION_RECONCILIATION_REQUIRED');
 assert.equal(Gate.reconcile([{date:'2026-09-10'}],plan).reason,'OUTSIDE_INCREMENTAL_WINDOW');
 assert.equal(Gate.reconcile([{date:'2026-09-07'}],plan).reason,'OUTSIDE_INCREMENTAL_WINDOW');
});

test('missing action evidence and holes cannot advance stored history',()=>{
 const plan=Gate.plan('2026-09-04',{state:'AVAILABLE',date:'2026-09-09'},calendar);
 assert.deepEqual(plan.expectedDates,['2026-09-08','2026-09-09']);
 assert.equal(Gate.reconcile([{date:'2026-09-09',splitFactor:1,dividend:0}],plan).reason,'MISSING_SESSION_BAR');
 assert.equal(Gate.reconcile([{date:'2026-09-08',splitFactor:null,dividend:null}],plan).reason,'CORPORATE_ACTION_EVIDENCE_MISSING');
 assert.equal(Gate.reconcile([{date:'2026-09-07',splitFactor:1,dividend:0}],plan).reason,'NON_TRADING_SESSION_BAR');
 assert.equal(Gate.plan('2024-12-31',{state:'AVAILABLE',date:'2026-09-09'},null).reason,'CALENDAR_UNAVAILABLE');
});
test('handelsfreie Tage: Bars am 25.12.2026, 01.01.2027 und am Wochenende fallen weg, Handelstage bleiben (Tiingo 25.12.2026)',()=>{
 for(const d of ['2026-12-25','2027-01-01','2026-12-26','2026-11-26'])assert.equal(Gate.isClosedDay(d,calendar,'XNYS'),true,d);
 for(const d of ['2026-12-24','2026-12-28','2026-12-31'])assert.equal(Gate.isClosedDay(d,calendar,'XNYS'),false,d);
 const r=Gate.dropClosedDays([['2026-12-23',1],['2026-12-24',2],['2026-12-25',2],['2026-12-28',3]],calendar,'XNYS');
 assert.deepEqual(r.points,[['2026-12-23',1],['2026-12-24',2],['2026-12-28',3]]);
 assert.deepEqual(r.dropped,['2026-12-25']);
 assert.deepEqual(Gate.dropClosedDays([{date:'2027-01-01'},{date:'2027-01-04'}],calendar,'XNYS').points,[{date:'2027-01-04'}]);
 // Boerse ohne Kalender oder kein Kalender: nichts verwerfen
 assert.equal(Gate.dropClosedDays([['2026-12-25',1]],calendar,'XXXX').points.length,1);
 assert.equal(Gate.dropClosedDays([['2026-12-25',1]],null,'XNYS').points.length,1);
 // Japan: eigener Kalender, 25.12. ist dort ein Handelstag
 assert.equal(Gate.isClosedDay('2026-12-25',calendar,'XTKS'),calendar.exchanges.XTKS.holidays.includes('2026-12-25'));
});
test('Preiswahrheit: der Store nimmt keine Bar an handelsfreien Tagen und entfernt vorhandene (ADR-002, 25.12.2026)',async()=>{
 const {mkdtempSync,rmSync,writeFileSync,mkdirSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const Store=require('../engines/market-store.js'),dir=mkdtempSync(join(tmpdir(),'store-fei-'));
 const bar=(date,close)=>({date,open:close,high:close,low:close,close,volume:1});
 try{
  // Altbestand mit Feiertags-Bar, ohne die Regel geschrieben
  mkdirSync(join(dir,'w/tiingo/daily'),{recursive:true});
  writeFileSync(join(dir,'w/tiingo/daily/ref_X.json'),JSON.stringify({securityId:'ref_X',provider:'tiingo',bars:[bar('2026-12-23',1),bar('2026-12-24',2),bar('2026-12-25',2)]}));
  const store=Store.createMarketStore({root:new URL('../../',import.meta.url).pathname,providerId:'tiingo',workingDir:join(dir,'w'),publishedDir:join(dir,'p')});
  assert.equal(store.lastStoredDate('ref_X'),'2026-12-25');
  assert.deepEqual(store.pruneClosedDays('ref_X').droppedClosed,['2026-12-25']);
  assert.equal(store.lastStoredDate('ref_X'),'2026-12-24');
  assert.deepEqual(store.pruneClosedDays('ref_X').droppedClosed,[]);
  const m=store.mergeBars('ref_X',[bar('2026-12-25',2),bar('2026-12-28',3),bar('2027-01-01',3),bar('2027-01-04',4)]);
  assert.deepEqual(m.droppedClosed,['2026-12-25','2027-01-01']);
  assert.deepEqual(store.readBars('ref_X').bars.map(b=>b.date),['2026-12-23','2026-12-24','2026-12-28','2027-01-04']);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
