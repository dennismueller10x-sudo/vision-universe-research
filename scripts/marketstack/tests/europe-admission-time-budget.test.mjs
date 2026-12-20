// Regression for the admission run 50615258474 (20.12.2026): 133 European
// candidates with /eod history from 2010 ran the whole 120-minute job without a
// log line and ended without report or commit. Cause: collect() bound every
// normalized observation to its raw page by hashing the whole series once per
// observation and scanning every raw row per observation (quadratic, ~85 s per
// 4,200-row history). Fake provider only (no network); outputs in temp dirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const Calendar=require('../../../core/europe-exchange-calendar.js');
const root=new URL('../../../',import.meta.url).pathname;
const R=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const A=await import(join(root,'scripts/marketstack/europe-discover-admission.mjs'));
const B=await import(join(root,'scripts/marketstack/europe-blue-chip-members.mjs'));
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const members=JSON.parse(await readFile(join(root,'providers/marketstack/europe-index-members.json'),'utf8'));
let baseline;const base=async()=>baseline??=await R.loadBaseline(root);
const runNow=b=>new Date(Date.parse(b.manifest.generatedAt)+60000).toISOString();
const quiet=()=>{};

/** Synthetic /eod provider: every session of the MIC from `floor`, paginated. */
function eodTransport(now,{floor='2010-01-01',onEod=quiet,repeat=false,total=null}={}){
 return async url=>{
  const u=new URL(url),h={get:k=>({'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':'90000'})[k.toLowerCase()]??null};
  if(/\/tickers\//.test(u.pathname)){const sym=decodeURIComponent(u.pathname.split('/').pop()),t=TICKERS[sym];
   return {status:200,headers:h,text:async()=>JSON.stringify({name:t.name,symbol:sym,isin:t.isin,stock_exchange:{mic:t.mic}})};}
  const symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),limit=Number(u.searchParams.get('limit')),offset=Number(u.searchParams.get('offset')||0);
  onEod(symbol);
  const days=Calendar.sessions(mic,from>floor?from:floor,to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date);
  const all=days.map((d,i)=>{const c=+(40*(1+i/9000)).toFixed(4);return {open:c,high:c,low:c,close:c,volume:1000,adj_close:c,split_factor:1,dividend:0,name:symbol,exchange_code:mic,asset_type:'Stock',price_currency:'eur',symbol,exchange:mic,date:d+'T00:00:00+0000'};});
  const data=repeat?all.slice(0,limit):all.slice(offset,offset+limit);
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit,offset,count:data.length,total:total??all.length},data})};
 };
}
const TICKERS={};
function blueFile(n){
 const mk=i=>{const isin='FI00TBUD'+String(i).padStart(3,'0')+'0',name='Budget'+'ABCDEFGH'[i]+' Oyj',symbol='TB'+'ABCDEFGH'[i]+'.HE';TICKERS[symbol]={isin,mic:'XHEL',name};
  return {isin,name,indexes:['OMXH25'],scope:B.EUROPE_SCOPE,listing:{mic:'XHEL',providerSymbol:symbol,currency:'EUR',providerIsin:isin,providerName:name,binding:'PROVIDER_ISIN_MATCH'},
   issuer:{lei:('TEST'+isin+'00000000').slice(0,20),isin,legalName:name,jurisdiction:'FI',country:'FI',legalAddressCountry:'FI',entityStatus:'ACTIVE',registrationStatus:'ISSUED',otherNames:[],headquartersCountry:'FI',category:'GENERAL',basis:'GLEIF_ISIN_LEI_MAPPING',recordSha256:sha(isin)},nameCheck:'AGREES',resolution:'RESOLVED'};};
 return {schema:B.SCHEMA,asOf:'2026-12-20',sources:Object.keys(B.EUROPE_INDEXES).map(index=>({index,url:'https://example.invalid/'+encodeURIComponent(index),sha256:sha(index),retrievedAt:'2026-12-20T05:24:30Z'})),members:Array.from({length:n},(_,i)=>mk(i))};
}
const listing=(sym,mic='XHEL')=>({securityId:'ref_'+sym,listingId:'marketstack:'+mic+':'+sym,providerTicker:sym,mic,currency:'EUR',isin:'FI0000000000'});

test('collect binds a 2010 history (5 pages per listing) in linear time; the hung run took ~85 s per listing',async()=>{
 const b=await base(),now=runNow(b),priv=await mkdtemp(join(tmpdir(),'eu-budget-collect-'));
 try{
  const ops=['TBA.HE','TBB.HE','TBC.HE'].map(s=>({securityId:'ref_'+s,listing:listing(s),from:'2010-01-01',to:now.slice(0,10)}));
  const t0=Date.now(),lines=[];
  const c=await R.collect({operations:ops,apiKey:'test-key',fetchImpl:eodTransport(now),privateDir:join(priv,'run'),maxCredits:30,sleep:async()=>{},maxPages:6,onProgress:p=>lines.push(p)});
  const ms=Date.now()-t0;
  assert.ok(ms<20000,'three 2010 histories in '+ms+' ms (quadratic binding: several minutes)');
  for(const op of ops){const r=c.results.get(op.securityId);assert.equal(r.ok,true);assert.ok(r.observations.length>4000,'history from 2010');assert.equal(r.responses.length,5);
   // Same provenance as before: first raw page with the row, one series hash.
   const norm=new Set(r.observations.map(o=>o.provenance.normalizedSha256));assert.equal(norm.size,1);
   for(const [i,o] of r.observations.entries())assert.equal(o.provenance.rawResponseId,r.responses[Math.floor(i/1000)].id);}
  assert.deepEqual(lines.map(p=>[p.done,p.total,p.ok,p.failed,p.reservedCredits]),[[1,3,1,0,5],[2,3,2,0,10],[3,3,3,0,15]]);
  assert.equal(c.summary.timeBudgetReached,undefined);
 }finally{await rm(priv,{recursive:true,force:true});}
});

test('paging is bounded: a provider that ignores the offset stops after the repeated page; an endless total stops at maxPages',async()=>{
 const b=await base(),now=runNow(b),priv=await mkdtemp(join(tmpdir(),'eu-budget-pages-'));
 try{
  let calls=0;
  const rep=await R.collect({operations:[{securityId:'ref_X',listing:listing('TBA.HE'),from:'2010-01-01',to:now.slice(0,10)}],apiKey:'test-key',fetchImpl:eodTransport(now,{repeat:true,onEod:()=>calls++}),privateDir:join(priv,'a'),maxCredits:30,sleep:async()=>{},maxPages:6});
  assert.equal(rep.results.get('ref_X').ok,false);assert.match(rep.results.get('ref_X').reason,/paginationRepeated/);assert.ok(calls<=4,'calls '+calls);
  calls=0;
  const endless=await R.collect({operations:[{securityId:'ref_Y',listing:listing('TBB.HE'),from:'2010-01-01',to:now.slice(0,10)}],apiKey:'test-key',fetchImpl:eodTransport(now,{total:10**9,onEod:()=>calls++}),privateDir:join(priv,'b'),maxCredits:30,sleep:async()=>{},maxPages:6});
  assert.equal(endless.results.get('ref_Y').ok,false);assert.ok(calls<=12,'calls '+calls+' (6 pages, one retry pass)');
 }finally{await rm(priv,{recursive:true,force:true});}
});

test('time budget: no history request after the budget, the rest is deferred, what was collected is published, the log has counts only',async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'eu-budget-')),out=join(tmp,'discover/data/europe'),priv=await mkdtemp(join(tmpdir(),'eu-budget-private-'));
 try{
  const b=await base(),now=runNow(b),blue=blueFile(4),bluePath=join(tmp,'blue.json'),membersPath=join(tmp,'members.json');
  await writeFile(bluePath,JSON.stringify(blue));await writeFile(membersPath,JSON.stringify(members));
  const isins=blue.members.map(m=>m.isin);
  // Fake clock: every /eod page costs ten minutes; budget 25 minutes.
  let t=Date.parse(now);const eod=[],lines=[];
  const fetchImpl=eodTransport(now,{floor:'2022-01-01',onEod:s=>{eod.push(s);t+=600000;}});
  const r=await A.admitPublication({root,out,membersPath,blueChipPath:bluePath,now,isins,apiKey:'test-key',fetchImpl,privateDir:join(priv,'run'),reportPath:join(tmp,'report.json'),sleep:async()=>{},timeBudgetMinutes:25,clock:()=>t,log:l=>lines.push(l)});
  assert.equal(r.failure,null);
  assert.deepEqual(new Set(eod).size,2,'only two listings requested');
  assert.equal(r.admitted.length,2);assert.deepEqual(r.deferred,isins.slice(2));
  assert.ok(!r.rejected.some(x=>isins.includes(x.isin)),'deferred is not rejected');
  assert.deepEqual(r.run.timeBudget,{minutes:25,reached:true,deferred:2});
  const saved=JSON.parse(await readFile(join(tmp,'report.json'),'utf8'));assert.deepEqual(saved.deferred,isins.slice(2));
  const next=await R.loadBaseline(root,out);
  assert.equal(next.catalog.securities.length,b.catalog.securities.length+2);
  assert.deepEqual(next.manifest.admission.deferred,isins.slice(2));
  assert.ok(!(next.manifest.refresh.preExcluded||[]).some(x=>isins.includes(x.isin)));
  // The next run picks up exactly the deferred candidates.
  const again=await A.admitPublication({root,out:join(tmp,'again'),baselineDir:out,membersPath,blueChipPath:bluePath,now,isins,dryRun:true});
  assert.deepEqual(again.plan.candidates.map(c=>c.isin),isins.slice(2));
  // Progress lines: counts, credits and minutes only (no provider values).
  assert.ok(lines.some(l=>/^EUROPE-ADMISSION-PROGRESS history 2\/4 \(with data 2, failed 0\), credits \d+/.test(l)),lines.join('\n'));
  assert.ok(lines.some(l=>/time budget of 25 min reached: 2 candidates deferred/.test(l)));
  assert.ok(lines.some(l=>/^EUROPE-ADMISSION-PROGRESS built: 2 admitted, 0 migrated, \d+ rejected, 2 deferred/.test(l)));
  for(const l of lines)assert.doesNotMatch(l,/\d+\.\d{3,}|close|open|isin|[A-Z]{2}[A-Z0-9]{9}\d/i);
  await assert.rejects(A.admitPublication({root,out,membersPath,blueChipPath:bluePath,now,isins,dryRun:true,timeBudgetMinutes:'0'}),/INVALID_TIME_BUDGET/);
 }finally{await rm(tmp,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});
