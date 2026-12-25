// Symbolumstellung der Pariser Titel (HTTP 422 auf MC.PA usw.) nur als Anhang an die veroeffentlichte Historie:
// Regression zu Lauf 50631193370 (die XPAR-Historie ab 2010 hatte die geprueften Schluesse ersetzt und 256 Credits
// gekostet). Nur synthetischer Marketstack-Transport (kein Netz); Ausgaben in Temp-Verzeichnisse.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mountEuropeBeforeParisMigration} from './fixtures/europe-before-paris-migration/mount.mjs';
const require=createRequire(import.meta.url);
const Calendar=require('../../../core/europe-exchange-calendar.js'),Admission=require('../../../core/europe-discover-eligibility.js'),Isolation=require('../../../core/europe-publication-isolation.js');
const root=new URL('../../../',import.meta.url).pathname;
const R=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const A=await import(join(root,'scripts/marketstack/europe-discover-admission.mjs'));
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const PARIS=['AC','AI','AIR','CDI','CS','DG','EL','ERF','MC','SOI','SU','TEP','VIE'].map(b=>'ref_'+b+'_PA_XPAR');
// Eingefrorene Veroeffentlichung vor der Pariser Umstellung (fixtures/europe-before-paris-migration): live sind die 13 Titel
// seit Lauf 50713021473 umgestellt und nicht mehr vorab ausgeschlossen.
const FROZEN=mountEuropeBeforeParisMigration();after(FROZEN.cleanup);
let baseline;const base=async()=>baseline??=await R.loadBaseline(root,FROZEN.dir);
const runNow=b=>new Date(Date.parse(b.manifest.generatedAt)+60000).toISOString();

/** Fake provider: /tickers bestaetigt ISIN und MIC; /eod liefert fuer das neue Symbol die veroeffentlichten
 *  Schluesse der Ueberlappung (verschoben um `drift`) und danach neue Tage. Zaehlt jede Anfrage. */
function provider(b,now,calls,{drift=0}={}){
 const bySymbol=new Map(b.catalog.securities.filter(s=>PARIS.includes(s.securityId)).map(s=>[s.listings[0].providerSymbol.replace(/\.PA$/,'.XPAR'),s]));
 return async url=>{
  const u=new URL(url),h={get:k=>({'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':'90000'})[k.toLowerCase()]??null};
  if(/\/tickers\//.test(u.pathname)){const sym=decodeURIComponent(u.pathname.split('/').pop()),s=bySymbol.get(sym);calls.push('tickers:'+sym);
   return s?{status:200,headers:h,text:async()=>JSON.stringify({name:s.name,symbol:sym,isin:s.isin,stock_exchange:{mic:'XPAR'}})}:{status:404,headers:h,text:async()=>JSON.stringify({error:{code:'not_found'}})};}
  const symbol=u.searchParams.get('symbols'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),s=bySymbol.get(symbol);calls.push('eod:'+symbol+':'+from);
  if(!s)return {status:422,headers:h,text:async()=>JSON.stringify({error:{code:'no_valid_symbols_provided'}})};
  const pts=b.long.get(s.securityId).points,last=pts.at(-1);
  const rows=[...pts.filter(p=>p[0]>=from&&p[0]<=to).map(([d,c])=>[d,+(c*(1+drift)).toFixed(4)]),
   ...Calendar.sessions('XPAR',last[0],to).filter(x=>x.date>last[0]&&Date.parse(x.close)<=Date.parse(now)).map((x,i)=>[x.date,+(last[1]*(1+(i+1)/3000)).toFixed(4)])];
  const data=rows.map(([d,c])=>({open:c,high:c,low:c,close:c,volume:1000,name:s.name,exchange_code:'XPAR',asset_type:'Stock',price_currency:'eur',symbol,exchange:'XPAR',date:d+'T00:00:00+0000'}));
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};
 };
}

test('Ueberlappungspruefung: enge Toleranz, letzter veroeffentlichter Tag Pflicht',()=>{
 const ov=[['2026-10-05',10],['2026-10-06',10.1],['2026-10-07',10.2],['2026-10-08',10.3],['2026-10-09',10.4]];
 const obs=(rows)=>rows.map(([d,c])=>({raw:{close:c},normalized:{tradingDate:d}}));
 assert.equal(A.overlapVerdict(ov,obs(ov)).ok,true);
 assert.equal(A.overlapVerdict(ov,obs(ov.map(([d,c])=>[d,c*1.0004]))).ok,true,'within 5 bp');
 const off=A.overlapVerdict(ov,obs(ov.map(([d,c],i)=>[d,i===2?c*1.01:c])));
 assert.equal(off.reason,'MIGRATION_OVERLAP_CLOSE_MISMATCH');assert.equal(off.overlap.mismatched,1);
 assert.equal(A.overlapVerdict(ov,obs(ov.slice(0,4))).reason,'MIGRATION_OVERLAP_LAST_PUBLISHED_DAY_MISSING');
 assert.equal(A.overlapVerdict(ov,obs(ov.slice(3))).reason,'MIGRATION_OVERLAP_TOO_SHORT');
 assert.equal(A.overlapVerdict(ov,obs([...ov,['2026-10-09',10.5]])).reason,'MIGRATION_OVERLAP_CLOSE_MISMATCH','two different closes for one day');
});

test('Kontinuitaetstor (rein): geaenderte Schluesse, Segmente oder Grenzen werden erkannt',async()=>{
 const b=await base(),long=b.long.get('ref_AC_PA_XPAR'),display=b.catalog.securities.find(s=>s.securityId==='ref_AC_PA_XPAR').listings[0].discoverDisplay.ranges;
 const before={long,display};
 assert.equal(A.migrationContinuity(before,before),null);
 const changed=structuredClone(long);changed.points[100][1]+=1;
 assert.equal(A.migrationContinuity(before,{long:changed,display}),'PUBLISHED_POINTS_CHANGED');
 // Die verworfene Variante aus Lauf 50631193370: eine neue Historie ab 2010 statt des Anhangs.
 const replaced={points:long.points.map(([d,c])=>[d,+(c*1.01).toFixed(4)]),segments:[long.points.map(([d,c])=>[d,+(c*1.01).toFixed(4)])]};
 assert.equal(A.migrationContinuity(before,{long:replaced,display}),'PUBLISHED_POINTS_CHANGED');
 const joined={points:long.points,segments:[long.points]};
 if(long.segments.length>1)assert.equal(A.migrationContinuity(before,{long:joined,display}),'PUBLISHED_SEGMENTS_CHANGED');
 const better=structuredClone(display);for(const k of Object.keys(better))if(k!=='1Y')better[k].chartStatus='CHART_READY';
 if(display.MAX.chartStatus!=='CHART_READY')assert.match(A.migrationContinuity(before,{long,display:better}),/^DISPLAY_QUALITY_IMPROVED/);
});

test('Probelauf ohne Anbieter: alle 13 Pariser Titel bestehen offline, keine Anfrage, wenige Credits geplant',async()=>{
 const b=await base(),now=runNow(b),calls=[];
 const mig=A.migrationCandidates(b.manifest,b.catalog);
 assert.deepEqual(mig.map(m=>m.securityId).sort(),[...PARIS].sort());
 const tmp=await mkdtemp(join(tmpdir(),'eu-mig-dry-'));let dry;
 try{dry=await A.admitPublication({root,baselineDir:FROZEN.dir,out:join(tmp,'out'),now,isins:mig.map(m=>m.member.isin),dryRun:true,fetchImpl:provider(b,now,calls)});}finally{await rm(tmp,{recursive:true,force:true});}
 assert.deepEqual(calls,[],'the dry run and its rehearsal never call the provider');
 assert.equal(dry.plan.rehearsal.passed,13);assert.deepEqual(dry.plan.rehearsal.failed,[]);
 // 13 Bindungspruefungen und 13 Anhangsfenster (hoechstens zwei Seiten), nicht 13 Historien ab 2010.
 assert.equal(dry.plan.worstCaseCredits,13+13*A.MIGRATION_APPEND.pages);
});

test('Umstellung haengt nur an: gepruefte Schluesse und Segmente byte-gleich, nur das Fenster wird abgefragt, der Refresh fuehrt mit dem neuen Symbol fort',async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'eu-mig-')),priv=await mkdtemp(join(tmpdir(),'eu-mig-private-'));
 try{
  const b=await base(),now=runNow(b),calls=[],out=join(tmp,'discover/data/europe');
  const isins=A.migrationCandidates(b.manifest,b.catalog).map(m=>m.member.isin);
  const r=await A.admitPublication({root,baselineDir:FROZEN.dir,out,now,isins,apiKey:'test-key',fetchImpl:provider(b,now,calls),privateDir:join(priv,'run'),sleep:async()=>{}});
  assert.equal(r.failure,null);assert.equal(r.migrated.length,13);assert.equal(r.admitted.length,0);
  assert.equal(calls.length,26,'one /tickers and one /eod request per title');
  for(const id of PARIS){const w=A.migrationWindow(b.long.get(id)),sym=b.catalog.securities.find(s=>s.securityId===id).listings[0].providerSymbol.replace(/\.PA$/,'.XPAR');
   assert.ok(calls.includes('eod:'+sym+':'+w.from),id+' requests only from the overlap window');assert.ok(w.from>'2026-09-01');}
  const next=await R.loadBaseline(root,out),report=JSON.parse(await readFile(join(root,'docs/reports/europe-continuity-449-20261012/europe_449_safe_history.json'),'utf8'));
  for(const id of PARIS){
   const old=b.long.get(id),now2=next.long.get(id),row=report.rows.find(x=>x.securityId===id),s=next.catalog.securities.find(x=>x.securityId===id),l=s.listings[0],o=b.catalog.securities.find(x=>x.securityId===id).listings[0];
   // Gate discover/tests/europe-continuity-rematerialization.test.mjs, hier ueber die neue Ausgabe.
   assert.deepEqual(now2.points.slice(0,old.points.length),old.points,id+' every published close unchanged');
   assert.equal(hash(now2.points.slice(0,row.barCount)),row.sourcePointsSha256,id+' approved closes of 12.10. unchanged');
   assert.ok(now2.points.length>old.points.length&&now2.points.slice(old.points.length).every(p=>p[0]>old.points.at(-1)[0]),id+' only newer sessions');
   assert.deepEqual(now2.segments.slice(0,old.segments.length-1),old.segments.slice(0,-1),id+' closed segments unchanged');
   const win=l.discoverDisplay.ranges.MAX,oldWin=o.discoverDisplay.ranges.MAX;
   assert.deepEqual(win.segmentStartDates.slice(0,oldWin.segmentStartDates.length),oldWin.segmentStartDates);assert.equal(win.safeHistoryStart,oldWin.safeHistoryStart);
   assert.deepEqual(Object.keys(next.manifest.history[id]).sort(),Object.keys(b.manifest.history[id]).sort(),id+' offered ranges stay (ERF keeps 10Y)');
   assert.equal(hash(now2.points),l.discoverChart.ranges.MAX.pointsSha256);
   assert.equal(l.providerSymbol,l.identityAdmission.providerSymbol);assert.match(l.providerSymbol,/\.XPAR$/);assert.equal(l.listingId,o.listingId);
   assert.equal(l.identityAdmission.symbolMigration.kind,'APPEND_ONLY_AFTER_LAST_PUBLISHED_SESSION');
   assert.equal(l.discoverChart.calendarSourceSha256,next.calendar.calendars.XPAR.sourceSha256,id+' proofs bind the published calendar entry');
   assert.equal(Admission.evaluate(s,l,now).DISCOVER_ELIGIBLE,true,id);assert.deepEqual(l.discoverPublication,{status:'ADMITTED'});}
  for(const [mic,c] of Object.entries(b.calendar.calendars))assert.deepEqual(next.calendar.calendars[mic],c,mic);
  assert.ok(!next.manifest.refresh.preExcluded.some(x=>PARIS.includes(x.securityId)));
  Isolation.verify(next.manifest,next.catalog,sha);
  // Der Tagesrefresh danach fragt das neue Symbol ab, nicht mehr das alte (kein Vorab-Ausschluss).
  const later=Calendar.sessions('XPAR',new Date(Date.parse(now)+86400000).toISOString().slice(0,10),'2099-12-31')[0],refreshNow=new Date(Date.parse(later.close)+3600000).toISOString();
  const plan=R.planRefresh(next.catalog,refreshNow,{exclude:new Set(R.knownInvalidSymbols(next.manifest,next.catalog).map(k=>k.securityId))});
  for(const id of PARIS){const op=plan.operations.find(o=>o.securityId===id);assert.ok(op,id+' requested by the daily refresh');assert.match(op.listing.providerTicker,/\.XPAR$/);}
 }finally{await rm(tmp,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});

test('Abweichende Ueberlappung: Umstellung verworfen mit Grund, nichts geschrieben, nur das Fenster bezahlt',async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'eu-mig-bad-')),priv=await mkdtemp(join(tmpdir(),'eu-mig-bad-private-'));
 try{
  const b=await base(),now=runNow(b),calls=[],out=join(tmp,'discover/data/europe'),reportPath=join(tmp,'report.json');
  const isins=[b.catalog.securities.find(s=>s.securityId==='ref_AC_PA_XPAR').isin];
  await assert.rejects(A.admitPublication({root,baselineDir:FROZEN.dir,out,now,isins,apiKey:'test-key',fetchImpl:provider(b,now,calls,{drift:0.01}),privateDir:join(priv,'run'),sleep:async()=>{},reportPath}),/NO_SYMBOL_MIGRATION_PASSED:ref_AC_PA_XPAR=MIGRATION_OVERLAP_CLOSE_MISMATCH/);
  assert.deepEqual(calls,['tickers:AC.XPAR','eod:AC.XPAR:'+A.migrationWindow(b.long.get('ref_AC_PA_XPAR')).from]);
  await assert.rejects(access(join(out,'manifest.json')),'no publication written, so nothing to commit');
  const rep=JSON.parse(await readFile(reportPath,'utf8')),x=rep.rejected.find(y=>y.securityId==='ref_AC_PA_XPAR');
  assert.equal(x.reason,'MIGRATION_OVERLAP_CLOSE_MISMATCH');assert.equal(x.overlap.mismatched,5);assert.equal(rep.run.requests,2);
  assert.ok(!JSON.stringify(rep).match(/"close"/),'report carries counts, no provider closes');
 }finally{await rm(tmp,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});
