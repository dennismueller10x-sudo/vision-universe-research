// Europe Discover refresh: known-invalid provider symbols (HTTP 422
// no_valid_symbols_provided) are taken from the recorded evidence of the
// previous refresh and are not requested again. They stay BLOCKED with the
// identical reason, keep their identity, do not count towards the 22-blocked limit (only the run that first sees the 422 counts it),
// and are requested again only on an explicit re-probe.
// Synthetic transport only; every output goes to temp dirs, never discover/data.
import "../../scripts/quant/lib/frozen-data.mjs"; /* eingefrorener Datenstand (scripts/quant/lib/frozen-data.mjs, 22.11.2026) */
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const Calendar=require('../europe-exchange-calendar.js'),Isolation=require('../europe-publication-isolation.js');
const root=new URL('../../',import.meta.url).pathname;
const R=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const K=R.KNOWN_INVALID_POLICY,sha=x=>createHash('sha256').update(x).digest('hex');
/** Securities whose published 1Y display window is blocked by the unchanged
 * continuity gate (an unresolved or re-accepted price break with too few safe
 * sessions after it). A clean synthetic tail may or may not lift them, so the
 * tests take their expectations relative to the baseline: such a security is
 * never picked as a test case and may only end BLOCKED with
 * UNSAFE_DISPLAY_CONTINUITY (09.12.2026, same rule as europe-discover-refresh). */
const unsafeDisplay=b=>new Set(b.catalog.securities.filter(s=>s.listings[0].discoverDisplay?.ranges?.['1Y']?.chartStatus==='CHART_BLOCKED').map(s=>s.securityId));
const stillUnsafe=(blocked,exempt)=>blocked.filter(x=>exempt.has(x.securityId)&&x.reasonCode==='UNSAFE_DISPLAY_CONTINUITY');
const without=(blocked,extra)=>blocked.filter(x=>!extra.includes(x));
// Ausgangsstand ist der eingefrorene Stand (scripts/marketstack/tests/fixtures/europe-before-paris-migration/README.md), nicht die
// Live-Veroeffentlichung (25.12.2026, wie core/tests/europe-discover-refresh.test.mjs nach Lauf 51445783669): Die Testdaten leiten
// sich aus dem juengsten Schluss ab. Auf dem Live-Stand sind die vom Refresh nicht angefragten Fiscal-Titel zum ersten Kettenlauf
// (juengster Schluss + 10 Tage) ausserhalb von Feiertagswochen aelter als 7 Sitzungen und damit gesperrt; die Kette schlug dann fehl.
const {mountEuropeBeforeParisMigration}=await import(join(root,'scripts/marketstack/tests/fixtures/europe-before-paris-migration/mount.mjs'));
const fx=mountEuropeBeforeParisMigration(),FX=fx.dir;after(()=>fx.cleanup());
let baseline;
async function base(){return baseline??=await R.loadBaseline(root,FX);}

// Next date after `iso` with an XETR and an XPAR session, 19:00 UTC (after every Europe close).
function nextSession(iso,minDays=1){for(let t=Date.parse(iso.slice(0,10))+minDays*86400000;;t+=86400000){const d=new Date(t).toISOString().slice(0,10);if(Calendar.sessions('XETR',d,d).length&&Calendar.sessions('XPAR',d,d).length)return d+'T19:00:00.000Z';}}
const newest=b=>b.catalog.securities.map(x=>x.listings[0].discoverChart.lastDate).sort().at(-1);
// Juengster Schluss der Reihen, die der Lauf bei Marketstack abfragt (Auswahl der Testaktien): Fiscal-Preisweg-Reihen haelt er
// (FISCAL_SOURCE_HOLD), und ihr Schluss kann eine Sitzung weiter sein (Abruf nach Handelsschluss vor dem Abend-Refresh, Daten-Commit 61de0c176f).
const newestRequested=b=>b.catalog.securities.filter(x=>!R.isFiscalCloseSource(x)).map(x=>x.listings[0].discoverChart.lastDate).sort().at(-1);
// Titel am neuesten angefragten Kurstag: bevorzugt Xetra; ist Xetra an dem Tag geschlossen (z. B. Heiligabend), Paris.
const atNewest=(b,exempt)=>{const d=newestRequested(b),ok=m=>b.catalog.securities.filter(s=>s.listings[0].mic===m&&s.listings[0].discoverChart.lastDate===d&&!exempt.has(s.securityId));const x=ok('XETR');return x.length>=2?x:ok('XPAR');};

/** Synthetic /eod transport over the publication in dataDir. Symbols in
 * `invalid` get Marketstack's real 422 answer; calls are counted per symbol. */
function transport(catalog,dataDir,{now,invalid=new Set(),conflict=new Set(),jump=new Set(),calls=new Map()}){
 const bySymbol=new Map(catalog.securities.map(s=>[s.listings[0].providerSymbol+'@'+s.listings[0].mic,s]));let n=0;
 return async url=>{
  const u=new URL(url),symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),s=bySymbol.get(symbol+'@'+mic);
  calls.set(symbol,(calls.get(symbol)||0)+1);n++;
  const headers={'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':String(90000-n)},h={get:k=>headers[k.toLowerCase()]??null};
  if(invalid.has(symbol))return {status:422,headers:h,text:async()=>JSON.stringify({error:{code:'no_valid_symbols_provided',message:'No valid symbols provided.'}})};
  const series=JSON.parse(await readFile(join(dataDir,'series',s.securityId+'.json'),'utf8')),close=series.points.at(-1)[1];
  const days=Calendar.sessions(mic,from,to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date);
  const data=days.map((d,i)=>{const c=d===from?(conflict.has(s.securityId)?close+1:close):+(close*(jump.has(s.securityId)?3:1)*(1+i/1000)).toFixed(4);
   return {open:c,high:c,low:c,close:c,volume:1000,adj_close:c,split_factor:1,dividend:0,name:s.name,exchange_code:mic,asset_type:'Stock',price_currency:s.listings[0].currency.toLowerCase(),symbol,exchange:mic,date:d+'T00:00:00+0000'};});
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};
 };
}

test('known-invalid symbols come only from recorded 422 evidence of the last refresh (held and hash-bound BLOCKED)',async()=>{
 const b=await base(),known=R.knownInvalidSymbols(b.manifest,b.catalog);
 const held=new Set((b.manifest.refresh?.held||[]).filter(h=>h.reason===K.reasonCode).map(h=>h.securityId));
 assert.deepEqual(known.map(k=>k.securityId),(b.manifest.publication?.blocked||[]).filter(x=>held.has(x.securityId)&&x.reasonClass===K.reasonClass&&x.reasonCode===K.reasonCode).map(x=>x.securityId));
 for(const k of known){assert.equal(k.reasonClass,'PROVIDER_DATA_UNAVAILABLE');assert.equal(k.reasonCode,'PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422');assert.equal(k.source,'PREVIOUS_REFRESH_PROVIDER_REJECTION');assert.ok(Date.parse(k.lastProbedAt));}
 // Only the AMI.DE price break is not a provider rejection; it is never pre-excluded.
 assert.ok(!known.some(k=>k.securityId==='ref_AMI_DE_XETR'));
 // Synthetic manifests: both records are required; other reasons never qualify.
 const s=b.catalog.securities.slice(0,3).map(x=>({securityId:x.securityId,ticker:x.listings[0].ticker,mic:x.listings[0].mic,providerSymbol:x.listings[0].providerSymbol}));
 const blocked=(id,reasonClass=K.reasonClass,reasonCode=K.reasonCode)=>({securityId:id,ticker:null,mic:null,reasonClass,reasonCode,admissionReasons:[]});
 const m=(held,blockedList,preExcluded)=>({refresh:{evaluatedAt:'2026-11-03T16:07:47.486Z',held,...(preExcluded?{preExcluded}:{})},publication:{blocked:blockedList}});
 assert.deepEqual(R.knownInvalidSymbols({},b.catalog),[]);
 assert.deepEqual(R.knownInvalidSymbols(m([{securityId:s[0].securityId,reason:K.reasonCode}],[]),b.catalog),[],'held alone is not enough');
 assert.deepEqual(R.knownInvalidSymbols(m([],[blocked(s[0].securityId)]),b.catalog),[],'blocked alone is not enough');
 assert.deepEqual(R.knownInvalidSymbols(m([{securityId:s[0].securityId,reason:'PROVIDER_REQUEST_FAILED:internalError:internal_error:HTTP500'}],[blocked(s[0].securityId,K.reasonClass,'PROVIDER_REQUEST_FAILED:internalError:internal_error:HTTP500')]),b.catalog),[],'transient failures are requested again');
 const first=R.knownInvalidSymbols(m([{securityId:s[0].securityId,reason:K.reasonCode}],[blocked(s[0].securityId)]),b.catalog);
 assert.deepEqual(first.map(x=>[x.securityId,x.providerSymbol,x.mic,x.lastProbedAt]),[[s[0].securityId,s[0].providerSymbol,s[0].mic,'2026-11-03T16:07:47.486Z']]);
 // Carried forward: the time of the last real request stays; a changed provider symbol lapses the evidence.
 const carried=R.knownInvalidSymbols(m([{securityId:s[0].securityId,reason:K.reasonCode}],[blocked(s[0].securityId)],[{...first[0],lastProbedAt:'2026-11-01T17:47:00.000Z'}]),b.catalog);
 assert.equal(carried[0].lastProbedAt,'2026-11-01T17:47:00.000Z');
 assert.deepEqual(R.knownInvalidSymbols(m([{securityId:s[0].securityId,reason:K.reasonCode}],[blocked(s[0].securityId)],[{...first[0],providerSymbol:'OTHER.PA'}]),b.catalog),[]);
});

test('chain: a real 422 is not retried, the next run does not request it, keeps it BLOCKED with provenance and no longer counts it against the 5 % limit; only a re-probe requests it again',async()=>{
 const b=await base(),N=b.catalog.securities.length,M=N-b.catalog.securities.filter(R.isFiscalCloseSource).length,L=Isolation.maxBlockedFor(N),LIMIT=new RegExp('BLOCKED_SHARE_LIMIT_EXCEEDED:\\d+>'+L),tmp=await mkdtemp(join(tmpdir(),'eu-known-invalid-')),dir=join(tmp,'discover/data/europe'),outs=[];
 const exempt=unsafeDisplay(b),xetr=b.catalog.securities.filter(s=>s.listings[0].mic==='XETR'&&s.securityId!=='ref_AMI_DE_XETR'&&!exempt.has(s.securityId)).slice(0,2),invalid=new Set(xetr.map(s=>s.listings[0].providerSymbol)),ids=xetr.map(s=>s.securityId).sort();
 const run=async(opts,label)=>{const out=await mkdtemp(join(tmpdir(),'eu-known-invalid-'+label+'-'));outs.push(out);return {out,r:await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,privateDir:join(out+'-private','run'),apiKey:'test-key',sleep:async()=>{},...opts,out:opts.out||out})};};
 try{
  await cp(FX,dir,{recursive:true});
  // Run 1 (re-probe of everything): the provider rejects two symbols with 422.
  const now1=nextSession(newest(b)+'T00:00:00.000Z',10),calls1=new Map();
  const r1=(await run({out:dir,now:now1,reprobeKnownInvalid:true,fetchImpl:transport(b.catalog,dir,{now:now1,invalid,calls:calls1})},'r1')).r;
  for(const s of invalid)assert.equal(calls1.get(s),1,s+' a deterministic 422 is not retried');
  assert.equal(r1.run.requests,M,'no retry pass for the 422 answers (Fiscal-Titel fragt Marketstack nie an)');assert.deepEqual(r1.preExcluded,[]);
  const x1=stillUnsafe(r1.blocked,exempt);assert.deepEqual(without(r1.blocked,x1).map(x=>[x.securityId,x.reasonClass,x.reasonCode]),ids.map(id=>[id,K.reasonClass,K.reasonCode]));
  const m1=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));assert.deepEqual(m1.refresh.preExcluded,[]);assert.equal(m1.refresh.knownInvalidReprobe,true);
  const b1=await R.loadBaseline(root,dir);assert.deepEqual(R.knownInvalidSymbols(b1.manifest,b1.catalog).map(k=>[k.securityId,k.lastProbedAt]),ids.map(id=>[id,now1]));
  // Run 2 (scheduled, default): the two symbols are not requested at all.
  const now2=nextSession(now1),calls2=new Map();
  const {out:o2,r:r2}=await run({baselineDir:dir,now:now2,scheduled:true,fetchImpl:transport(b1.catalog,dir,{now:now2,invalid,calls:calls2})},'r2');
  for(const s of invalid)assert.equal(calls2.get(s),undefined,s+' not requested');
  assert.equal(r2.run.requests,M-2);assert.equal(r2.run.actualBilledCredits,M-2);assert.equal(r2.plan.excluded,2);
  const x2=stillUnsafe(r2.blocked,exempt);assert.equal(r2.failure,null);assert.equal(r2.admitted,N-2-x2.length);
  assert.deepEqual(without(r2.blocked,x2).map(x=>[x.securityId,x.reasonClass,x.reasonCode]),ids.map(id=>[id,K.reasonClass,K.reasonCode]),'same reason class and code as after the real request');
  const m2=JSON.parse(await readFile(join(o2,'manifest.json'),'utf8')),c2=JSON.parse(await readFile(join(o2,'catalog.json'),'utf8'));
  assert.deepEqual(m2.refresh.preExcluded.map(k=>[k.securityId,k.providerSymbol,k.lastProbedAt,k.source]),xetr.map(s=>[s.securityId,s.listings[0].providerSymbol,now1,K.source]).sort((a,b)=>a[0]<b[0]?-1:1));
  assert.deepEqual(m2.refresh.held.filter(h=>ids.includes(h.securityId)).map(h=>h.reason),[K.reasonCode,K.reasonCode]);
  assert.equal(m2.refresh.knownInvalidReprobe,false);assert.equal(m2.refresh.schedule,true);
  // Identity stays published; the catalog flag carries the reason (the site labels it), no chart, no price.
  for(const id of ids){const s=c2.securities.find(x=>x.securityId===id),o=b.catalog.securities.find(x=>x.securityId===id);assert.equal(s.isin,o.isin);assert.equal(s.listings[0].providerSymbol,o.listings[0].providerSymbol);assert.deepEqual(s.listings[0].discoverPublication,{status:'BLOCKED',reasonClass:K.reasonClass,reasonCode:K.reasonCode});}
  assert.equal(Isolation.verify(m2,c2,sha).blocked.length,2+x2.length);
  // Run 3: further faulty stocks up to the limit L (22 of 449) counted (with the baseline's unsafe ones) plus the two pre-excluded: published.
  // Fiscal-Titel (zweiter Preisweg) fragt dieser Lauf nicht an; acht Sitzungen spaeter sind sie ueber der Frische-Grenze (7) und zaehlen als PRICES_NOT_CURRENT mit.
  const fiscalIds=new Set(b1.catalog.securities.filter(R.isFiscalCloseSource).map(s=>s.securityId));
  const pool=b1.catalog.securities.filter(s=>!ids.includes(s.securityId)&&s.securityId!=='ref_AMI_DE_XETR'&&!exempt.has(s.securityId)&&!fiscalIds.has(s.securityId)).map(s=>s.securityId),n3=L-exempt.size-fiscalIds.size;
  // (a held stock is blocked by the unchanged freshness gate once its last close is more than three sessions old)
  const now3=nextSession(now1,8);
  const {out:o3,r:r3}=await run({baselineDir:dir,now:now3,fetchImpl:transport(b1.catalog,dir,{now:now3,invalid,conflict:new Set(pool.slice(0,n3))})},'r3');
  const x3=stillUnsafe(r3.blocked,exempt),f3=r3.blocked.filter(x=>fiscalIds.has(x.securityId)&&x.reasonClass==='PRICES_NOT_CURRENT').length,c3n=n3+x3.length+f3;assert.equal(f3,fiscalIds.size);
  assert.equal(r3.failure,null);assert.equal(r3.blocked.length,2+c3n);assert.equal(r3.countedBlocked,c3n);assert.equal(r3.admitted,N-2-c3n);
  const m3=JSON.parse(await readFile(join(o3,'manifest.json'),'utf8')),c3=JSON.parse(await readFile(join(o3,'catalog.json'),'utf8'));
  assert.equal(m3.publication.policy.countedBlocked,c3n);assert.equal(Isolation.verify(m3,c3,sha).blocked.length,2+c3n);
  // Without the pre-exclusion evidence the same list is too broad.
  assert.throws(()=>Isolation.verify({...m3,refresh:{...m3.refresh,preExcluded:[]}},c3,sha),LIMIT);
  // Run 3b: L+1 further faulty stocks are counted > L: the publication aborts.
  await assert.rejects(run({baselineDir:dir,now:now3,fetchImpl:transport(b1.catalog,dir,{now:now3,invalid,conflict:new Set(pool.slice(0,L+1))})},'r3b'),LIMIT);
  // Run 4: an explicit re-probe requests them again; served again, they are admitted.
  const calls4=new Map(),{r:r4}=await run({baselineDir:dir,now:now2,reprobeKnownInvalid:true,fetchImpl:transport(b1.catalog,dir,{now:now2,calls:calls4})},'r4');
  for(const s of invalid)assert.equal(calls4.get(s),1,s+' requested on re-probe');
  const x4=stillUnsafe(r4.blocked,exempt);assert.equal(r4.run.requests,M);assert.equal(r4.admitted,N-x4.length);assert.deepEqual(without(r4.blocked,x4),[]);assert.deepEqual(r4.preExcluded,[]);
 }finally{await rm(tmp,{recursive:true,force:true});for(const o of outs){await rm(o,{recursive:true,force:true});await rm(o+'-private',{recursive:true,force:true});}}
});

test('re-acceptance: only an identical provider conflict seen on two run days is accepted',()=>{
 const day=n=>new Date(Date.UTC(2026,10,n,21,50)).toISOString(),ev={kind:R.REACCEPT_POLICY.kinds[0],date:day(18).slice(0,10),publishedClose:6.68,providerClose:6.7},other={...ev,kind:'TAIL_CRITICAL_CLOSE_ISSUE'};
 const prev=at=>({securityId:'x',reason:ev.kind,evidence:[{...ev,observedAt:at}]}),first=day(19),sameDay=new Date(Date.UTC(2026,10,20,8)).toISOString(),now=day(20);
 assert.equal(R.reacceptance(prev(first),ev,now).firstObservedAt,first);
 assert.equal(R.reacceptance(prev(sameDay),ev,now),null,'same run day is not a second observation');
 assert.equal(R.reacceptance(prev(first),{...ev,providerClose:6.71},now),null,'a different provider close starts over');
 assert.equal(R.reacceptance({securityId:'x',reason:ev.kind},ev,now),null,'no evidence, no acceptance');
 assert.equal(R.reacceptance(prev(first),other,now),null,'only the two join conflicts');
});

test('chain: an overlap conflict and a jump at the join are held once with evidence, then re-accepted as a new segment without changing published prices',async()=>{
 const b=await base(),tmp=await mkdtemp(join(tmpdir(),'eu-reaccept-')),dir=join(tmp,'discover/data/europe'),outs=[];
 const exempt=unsafeDisplay(b),pick=atNewest(b,exempt).slice(0,2),[cs,js]=pick,conflict=new Set([cs.securityId]),jump=new Set([js.securityId]);
 const run=async(opts,label)=>{const out=await mkdtemp(join(tmpdir(),'eu-reaccept-'+label+'-'));outs.push(out);return {out,r:await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,privateDir:join(out+'-private','run'),apiKey:'test-key',sleep:async()=>{},reprobeKnownInvalid:true,...opts,out:opts.out||out})};};
 try{
  await cp(FX,dir,{recursive:true});
  const before=new Map(pick.map(s=>[s.securityId,b.long.get(s.securityId).points]));
  // Run 1: both conflicts are held and their evidence is recorded.
  const now1=nextSession(newest(b)+'T00:00:00.000Z');
  const r1=(await run({out:dir,baselineDir:dir,now:now1,fetchImpl:transport(b.catalog,dir,{now:now1,conflict,jump})},'r1')).r;
  const h1=new Map(r1.held.map(h=>[h.securityId,h]));
  const [OV,JU]=R.REACCEPT_POLICY.kinds;assert.equal(h1.get(cs.securityId).reason,OV);assert.equal(h1.get(js.securityId).reason,JU);
  const m1=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8')),e1=new Map(m1.refresh.held.map(h=>[h.securityId,h.evidence]));
  assert.deepEqual(e1.get(cs.securityId).map(e=>[e.kind,e.date,e.providerClose===e.publishedClose+1,e.observedAt]),[[OV,cs.listings[0].discoverChart.lastDate,true,now1]]);
  assert.equal(e1.get(js.securityId)[0].kind,JU);assert.deepEqual(m1.refresh.reaccepted,[]);
  // Run 2 (next run day, same provider answer): both re-accepted; old points unchanged, new closes start a new segment.
  const b1=await R.loadBaseline(root,dir),now2=nextSession(now1);
  const r2=(await run({out:dir,baselineDir:dir,now:now2,fetchImpl:transport(b1.catalog,dir,{now:now2,conflict,jump})},'r2')).r;
  assert.equal(r2.failure,null);
  const m2=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8')),b2=await R.loadBaseline(root,dir);
  assert.deepEqual(m2.refresh.reaccepted.map(x=>[x.securityId,x.kind,x.firstObservedAt]).sort(),[[cs.securityId,OV,now1],[js.securityId,JU,now1]].sort());
  for(const s of pick){const long=b2.long.get(s.securityId),old=before.get(s.securityId);
   assert.deepEqual(long.points.slice(0,old.length),old,'published closes are never changed');
   assert.ok(long.points.length>old.length,'new closes appended');
   assert.equal(long.segments.at(-1)[0][0],long.points[old.length][0],'the re-accepted closes start a new segment');
   assert.ok(b2.catalog.securities.find(x=>x.securityId===s.securityId).listings[0].discoverChart.ranges.MAX.refresh.reacceptance[0].firstObservedAt);}
  assert.ok(!m2.refresh.held.some(h=>pick.some(s=>s.securityId===h.securityId)),'no longer held');
  // A revised overlap close is admitted again at once; a factor-3 jump waits for the unchanged continuity gate (safe suffix).
  assert.ok(!r2.blocked.some(x=>x.securityId===cs.securityId),'overlap revision admitted');
  const unsafe=['UNSAFE_DISPLAY_CONTINUITY'];assert.deepEqual(r2.blocked.filter(x=>x.securityId===js.securityId).map(x=>x.reasonCode),unsafe);
 }finally{await rm(tmp,{recursive:true,force:true});for(const o of outs){await rm(o,{recursive:true,force:true});await rm(o+'-private',{recursive:true,force:true});}}
});

test('delisting register: official notice plus no close for five sessions; not requested, BLOCKED/DELISTED, not counted against the limit',async()=>{
 const b=await base(),tmp=await mkdtemp(join(tmpdir(),'eu-delisted-')),outs=[];
 const exempt=unsafeDisplay(b),s=atNewest(b,exempt)[0],l=s.listings[0];
 const notices={schema:'vu-europe-delisting-notices-1',policy:{minSessionsWithoutClose:5},notices:[{securityId:s.securityId,isin:s.isin,providerSymbol:l.providerSymbol,mic:l.mic,kind:'DELISTING_OFFER',announcedAt:'x',effectiveDate:null,sources:[{publisher:'issuer',url:'https://example.org/notice'}]}]};
 const last=l.discoverChart.lastDate,horizon=new Date(Date.parse(last)+60*86400000).toISOString().slice(0,10),after=n=>Calendar.sessions(l.mic,last,horizon).filter(x=>x.date>last)[n-1].date+'T19:00:00.000Z';
 assert.equal(R.europeDelistings(notices,b.catalog,after(4))[0].status,'ANNOUNCED');
 const sameDay=R.europeDelistings(notices,b.catalog,last+'T21:50:00.000Z')[0];assert.equal(sameDay.sessionsWithoutClose,0,'a close on the run day itself counts no missing session');
 const d5=R.europeDelistings(notices,b.catalog,after(5))[0],gone=['DELISTED','NOTICE_AND_NO_CLOSE',5];assert.deepEqual([d5.status,d5.basis,d5.sessionsWithoutClose],gone);
 assert.equal(R.europeDelistings({...notices,notices:[{...notices.notices[0],effectiveDate:last}]},b.catalog,after(1))[0].basis,'EFFECTIVE_DATE_REACHED');
 assert.throws(()=>R.europeDelistings({...notices,notices:[{...notices.notices[0],isin:'XX0000000000'}]},b.catalog,after(1)),/EUROPE_DELISTING_NOTICE_NOT_BOUND/);
 assert.throws(()=>R.europeDelistings({...notices,notices:[{...notices.notices[0],sources:[]}]},b.catalog,after(1)),/EUROPE_DELISTING_NOTICE_NOT_BOUND/);
 // In a run on the effective date: not requested, published as BLOCKED/DELISTED, not counted.
 const path=join(tmp,'notices.json');await (await import('node:fs/promises')).writeFile(path,JSON.stringify({...notices,notices:[{...notices.notices[0],effectiveDate:last}]}));
 const now=nextSession(last+'T00:00:00.000Z'),calls=new Map(),out=await mkdtemp(join(tmpdir(),'eu-delisted-out-'));outs.push(out);
 try{
  const r=await R.refreshPublication({delistingNoticesPath:path,root,baselineDir:FX,out,privateDir:join(out+'-private','run'),apiKey:'test-key',sleep:async()=>{},reprobeKnownInvalid:true,now,fetchImpl:transport(b.catalog,FX,{now,calls})});
  assert.equal(calls.get(l.providerSymbol),undefined,'not requested');assert.equal(r.run.requests,b.catalog.securities.filter(x=>!R.isFiscalCloseSource(x)).length-1);
  const D=Isolation.DELISTED;assert.deepEqual(r.blocked.filter(x=>x.securityId===s.securityId).map(x=>[x.reasonClass,x.reasonCode]),[[D.reasonClass,D.reasonCode]]);
  assert.equal(r.countedBlocked,r.blocked.length-1);
  const m=JSON.parse(await readFile(join(out,'manifest.json'),'utf8')),c=JSON.parse(await readFile(join(out,'catalog.json'),'utf8'));
  assert.deepEqual(m.refresh.delisted.map(x=>[x.securityId,x.status]),[[s.securityId,D.reasonClass]]);
  const flag={status:'BLOCKED',...D};assert.deepEqual(c.securities.find(x=>x.securityId===s.securityId).listings[0].discoverPublication,flag);
  assert.equal(Isolation.verify(m,c,sha).blocked.some(x=>x.reasonClass===D.reasonClass),true);
 }finally{await rm(tmp,{recursive:true,force:true});for(const o of outs){await rm(o,{recursive:true,force:true});await rm(o+'-private',{recursive:true,force:true});}}
});

test('the committed delisting notices are bound to the published catalog',async()=>{
 const b=await R.loadBaseline(root),n=JSON.parse(await readFile(join(root,R.DELISTING_NOTICES),'utf8')); // Live-Stand, bewusst: Register gegen den veroeffentlichten Katalog
 const d=R.europeDelistings(n,b.catalog,b.manifest.generatedAt);
 assert.deepEqual(d.map(x=>x.securityId),n.notices.map(x=>x.securityId).sort());
});
