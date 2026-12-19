// Europe Discover admission (owner decision 19.12.2026): new index members are
// appended to the published, hash-bound projection through the producer.
// Synthetic Marketstack transport only (no network); outputs go to a temp dir.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const Calendar=require('../../../core/europe-exchange-calendar.js'),Admission=require('../../../core/europe-discover-eligibility.js'),Isolation=require('../../../core/europe-publication-isolation.js'),Sessions=require('../../../core/europe-session-proof.js');
const root=new URL('../../../',import.meta.url).pathname;
const R=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const A=await import(join(root,'scripts/marketstack/europe-discover-admission.mjs'));
const M=await import(join(root,'scripts/marketstack/europe-index-members.mjs'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const members=JSON.parse(await readFile(join(root,'providers/marketstack/europe-index-members.json'),'utf8'));
let baseline;const base=async()=>baseline??=await R.loadBaseline(root);
// Run time: one minute after the published evaluation (proofs stay fresh).
const runNow=b=>new Date(Date.parse(b.manifest.generatedAt)+60000).toISOString();

/** Two synthetic members outside the published catalog (never real ISINs). */
const HAMBORNER='DE000A3H2333',REIT='DE000TEST091';
// The committed exception is keyed by Hamborner's ISIN; the run test uses the same rule for a synthetic REIT.
const exceptions={[REIT]:{...A.ASSET_TYPE_EXCEPTIONS[HAMBORNER],name:'Test REIT AG'}};
function syntheticMembers(){
 const m=structuredClone(members),mk=(isin,mnemonic,name,country,indexes,scope='INDEX')=>({isin,name,indexes,scope,xetra:{mnemonic,instrument:name.toUpperCase(),instrumentType:'CS',status:'Active',settlementCurrency:'EUR',primaryMarketMic:'XETR',productGroup:indexes[0]||'DEUTSCHLAND'},
  issuer:{lei:('TEST'+mnemonic+'0000000000000000').slice(0,20),isin,legalName:name,jurisdiction:country,country,legalAddressCountry:country,entityStatus:'ACTIVE',registrationStatus:'ISSUED',otherNames:[],headquartersCountry:country,category:'GENERAL',basis:'GLEIF_ISIN_LEI_MAPPING',recordSha256:sha(isin)},resolution:'RESOLVED'});
 m.members=[mk('DE000TEST018','TSTA','Test Alpha AG','DE',['DAX']),mk('LU000TEST023','TSTB','Test Beta S.A.','LU',['MDAX','TecDAX']),mk('DE000TEST026','TSTC','Test Gamma AG','DE',['SDAX']),
  mk('DE000TEST034','TSTD','Test Delta AG','DE',['SDAX']),mk('BG000TEST011','TSTE','Test Epsilon AD','BG',['SDAX']),{isin:'DE000TEST042',name:'Test Ohne Xetra AG',indexes:['SDAX'],xetra:null,issuer:null,resolution:'NO_ACTIVE_XETRA_CASH_SHARE_LINE'},
  mk('DE000TEST059','TSTF','Test Zeta AG','DE',[],'GERMAN_XETRA_EQUITY'),mk('DE000TEST067','TSTG','Test Eta AG','DE',[],'GERMAN_XETRA_EQUITY'),mk('DE000TEST075','TSTH','Thetatest AG','DE',['SDAX']),
  mk('LU000TEST080','TSTI','Test Iota S.A.','LU',[],'GERMAN_XETRA_EQUITY'),
  mk(REIT,'TSTR','Test REIT AG','DE',['SDAX']),...m.members];
 return m;
}

/** Synthetic /eod transport: full history from 2022 for normal symbols, a 3x
 * break for `jump`, a 422 for `invalid`, ten sessions for `young`, ETF rows for `etf`. */
function transport(now,{invalid=new Set(),jump=new Set(),young=new Set(),etf=new Set(),thin=new Set(),tickers=[],calls=[]}={}){
 let n=0;
 return async url=>{
  const u=new URL(url);
  if(/\/tickerslist$/.test(u.pathname)||/\/tickers\//.test(u.pathname)){n++;calls.push(u.pathname.split('/').pop());
   const headers={'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':String(90000-n)},h={get:k=>headers[k.toLowerCase()]??null};
   if(/\/tickerslist$/.test(u.pathname)){const q=(u.searchParams.get('search')||'').toLowerCase(),data=tickers.filter(t=>t.name.toLowerCase().includes(q)).map(t=>({name:t.name,ticker:t.symbol,has_eod:true,stock_exchange:{mic:'XETR'}}));
    return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit:100,offset:0,count:data.length,total:data.length},data})};}
   const sym=decodeURIComponent(u.pathname.split('/').pop()),t=tickers.find(x=>x.symbol===sym);
   return t?{status:200,headers:h,text:async()=>JSON.stringify({name:t.name,symbol:t.symbol,isin:t.isin,stock_exchange:{mic:'XETR'}})}:{status:404,headers:h,text:async()=>JSON.stringify({error:{code:'not_found'}})};
  }
  const symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),limit=Number(u.searchParams.get('limit')),offset=Number(u.searchParams.get('offset')||0);
  calls.push(symbol);n++;
  const headers={'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':String(90000-n)},h={get:k=>headers[k.toLowerCase()]??null};
  if(invalid.has(symbol))return {status:422,headers:h,text:async()=>JSON.stringify({error:{code:'no_valid_symbols_provided',message:'No valid symbols provided.'}})};
  let days=Calendar.sessions(mic,from>'2022-01-01'?from:'2022-01-01',to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date);
  if(young.has(symbol))days=days.slice(-10);
  // Thinly traded: three isolated sessions without a close among the last 20.
  if(thin.has(symbol)){const cut=new Set([3,9,15].map(k=>days[days.length-1-k]));days=days.filter(d=>!cut.has(d));}
  const all=days.map((d,i)=>{const c=+(50*(jump.has(symbol)&&d<'2024-06-03'?3:1)*(1+i/4000)).toFixed(4);
   return {open:c,high:c,low:c,close:c,volume:1000,adj_close:c,split_factor:1,dividend:0,name:symbol,exchange_code:mic,asset_type:etf.has(symbol)?'ETF':'Stock',price_currency:'eur',symbol,exchange:mic,date:d+'T00:00:00+0000'};});
  const data=all.slice(offset,offset+limit);
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit,offset,count:data.length,total:all.length},data})};
 };
}

test('the committed membership file names all four indexes with resolved Xetra lines and issuers',()=>{
 assert.equal(members.schema,'vu-europe-index-members-2');
 assert.deepEqual({...members.counts,germanEquities:undefined},{DAX:40,MDAX:50,SDAX:70,TecDAX:30,germanEquities:undefined});
 assert.ok(members.counts.germanEquities>200,'all other German Xetra equities are members of the broad scope');
 assert.equal(members.members.filter(m=>m.scope==='GERMAN_XETRA_EQUITY').length,members.counts.germanEquities);
 for(const m of members.members.filter(x=>x.scope==='GERMAN_XETRA_EQUITY')){assert.deepEqual(m.indexes,[],m.isin);assert.ok(M.germanIssuer(m.issuer),m.isin);assert.ok(!M.SECONDARY_LINE.test(m.xetra.instrument),m.isin);}
 // December 2026 review (STOXX, effective 21.12.2026): Befesa MDAX, SUSS/Gerresheimer/adesso SDAX, Energiekontor and Medios out.
 const idx=isin=>members.members.find(m=>m.isin===isin)?.indexes;
 assert.deepEqual(idx('LU1704650164'),['MDAX']);assert.deepEqual(idx('DE000A1K0235'),['SDAX','TecDAX']);assert.deepEqual(idx('DE000A0LD6E6'),['SDAX']);assert.deepEqual(idx('DE000A0Z23Q5'),['SDAX']);
 assert.deepEqual(idx('DE0005313506'),[]);assert.deepEqual(idx('DE000A1MMCC8'),[]);
 for(const i of M.INDEXES)assert.equal(members.members.filter(m=>m.indexes.includes(i)).length,members.counts[i],i);
 assert.equal(new Set(members.members.map(m=>m.isin)).size,members.members.length);
 assert.match(members.xetraReference.sha256,/^[a-f0-9]{64}$/);
 for(const m of members.members.filter(x=>x.resolution==='RESOLVED')){assert.equal(m.xetra.instrumentType,'CS',m.isin);assert.match(m.issuer.lei,/^[A-Z0-9]{20}$/);assert.match(m.issuer.recordSha256,/^[a-f0-9]{64}$/);}
 // Mercedes-Benz, Fresenius and Qiagen are DAX members (owner 19.12.2026).
 for(const isin of ['DE0007100000','DE000FRE5EN2','NL0015002SN0'])assert.ok(members.members.find(m=>m.isin===isin).indexes.includes('DAX'),isin);
});

test('membership resolver parses the official Xetra list and binds GLEIF without network',async()=>{
 const csv=['Market:;XETR','Date Last Update:;21.12.2026','Product Status;Instrument Status;Instrument;ISIN;MIC Code;Mnemonic;Instrument Type;Settlement Currency;Primary Market MIC Code;Product Assignment Group Description',
  'Active;Active;TEST ALPHA;DE000TEST018;XETR;TSTA;CS;EUR;XETR;DAX','Active;Active;TEST BETA;LU000TEST023;XETR;TSTB;ETF;EUR;XETR;MDAX'].join('\n');
 const input={schema:'vu-europe-index-members-1',asOf:'2026-12-19',members:[{isin:'DE000TEST018',name:'Test Alpha',indexes:['DAX']},{isin:'LU000TEST023',name:'Test Beta',indexes:['MDAX'],leiReview:{lei:'TESTLEI0000000000002'}}]};
 const gleif=lei=>({data:{id:lei,attributes:{lei,entity:{legalName:{name:'Test Beta S.A.'},jurisdiction:'LU',status:'ACTIVE',otherNames:[]},registration:{status:'ISSUED'}}}});
 const fetchImpl=async url=>({ok:true,status:200,json:async()=>url.includes('DE000TEST018')?{data:[{id:'TESTLEI0000000000001',attributes:{lei:'TESTLEI0000000000001',entity:{legalName:{name:'Test Alpha AG'},jurisdiction:'DE',status:'ACTIVE'},registration:{status:'ISSUED'}}}]}:url.includes('/lei-records/')?gleif('TESTLEI0000000000002'):{data:[]}});
 const out=await M.resolveMembers({members:input,xetraCsv:Buffer.from(csv,'latin1'),xetraUrl:'https://example.invalid/xetra.csv',fetchImpl,now:'2026-12-19T10:00:00.000Z',sleep:async()=>{}});
 assert.equal(out.xetraReference.dateLastUpdate,'2026-12-21');
 assert.equal(out.members[0].resolution,'RESOLVED');assert.equal(out.members[0].xetra.mnemonic,'TSTA');assert.equal(out.members[0].issuer.basis,'GLEIF_ISIN_LEI_MAPPING');
 assert.equal(out.members[1].xetra,null,'an ETF line is not a cash share');assert.equal(out.members[1].resolution,'NO_ACTIVE_XETRA_CASH_SHARE_LINE');assert.equal(out.members[1].issuer.basis,'GLEIF_LEI_RECORD_NAME_REVIEWED');
});

test('candidates: published ISINs are skipped, unresolved members carry a reason, identity only via core/identity.js',async()=>{
 const b=await base(),m=syntheticMembers(),{candidates,skipped}=A.admissionCandidates(m,b.catalog);
 const published=new Set(b.catalog.securities.map(s=>s.isin));
 assert.ok(candidates.every(c=>!published.has(c.member.isin)));
 const alpha=candidates.find(c=>c.member.isin==='DE000TEST018');
 assert.deepEqual([alpha.symbol,alpha.securityId,alpha.listingId,alpha.companyId],['TSTA.DE','ref_TSTA_DE_XETR','marketstack:XETR:TSTA.DE','LEI:TESTTSTA000000000000']);
 assert.match(alpha.instrumentId,/^vu_[a-f0-9]{14}$/);
 assert.deepEqual(skipped.find(s=>s.isin==='DE000TEST042').reason,'NO_ACTIVE_XETRA_CASH_SHARE_LINE');
 assert.equal(A.admissionCandidates(m,b.catalog,{isins:['DE000TEST018']}).candidates.length,1);
});

test('admission appends gate-passing members, records rejections, retags indexes and keeps every safety property; the next refresh reproduces them',async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'eu-admission-')),out=join(tmp,'discover/data/europe'),priv=await mkdtemp(join(tmpdir(),'eu-admission-private-'));
 try{
  const b=await base(),now=runNow(b),m=syntheticMembers(),membersPath=join(tmp,'members.json');await writeFile(membersPath,JSON.stringify(m));
  const isins=['DE000TEST018','LU000TEST023','DE000TEST026','DE000TEST034','BG000TEST011','DE000TEST042','DE000TEST059','DE000TEST067','DE000TEST075','LU000TEST080',REIT],calls=[];
  const ids=['ref_TSTA_DE_XETR','ref_TSTB_DE_XETR','ref_TSTE_DE_XETR','ref_TSTF_DE_XETR','ref_TSTH1_DE_XETR','ref_TSTR_DE_XETR'],K=ids.length;
  const fetchImpl=transport(now,{jump:new Set(['TSTB.DE']),invalid:new Set(['TSTC.DE','TSTH.DE']),young:new Set(['TSTD.DE']),thin:new Set(['TSTG.DE']),etf:new Set(['TSTR.DE']),
   tickers:[{name:'Thetatest AG',symbol:'TSTH1.DE',isin:'DE000TEST075'},{name:'Gammaware AG',symbol:'GMW.DE',isin:'DE000GAMMA00'}],calls});
  // Dry run: no request.
  const dry=await A.admitPublication({root,out,membersPath,now,isins,dryRun:true});
  assert.equal(dry.requests,0);assert.equal(dry.plan.candidates.length,9);assert.equal(calls.length,0);
  // Index members first, then the broad German scope.
  assert.deepEqual(dry.plan.candidates.slice(-2).map(c=>c.isin),['DE000TEST059','DE000TEST067']);
  await assert.rejects(A.admitPublication({root,out,membersPath,now,isins,maxCredits:10,apiKey:'test-key',fetchImpl}),/PLANNED_REQUESTS_EXCEED_CREDIT_CAP/);
  const report=join(tmp,'report.json'),r=await A.admitPublication({root,out,membersPath,now,isins,apiKey:'test-key',fetchImpl,privateDir:join(priv,'run'),reportPath:report,sleep:async()=>{},assetTypeExceptions:exceptions});
  assert.equal(r.failure,null);
  assert.deepEqual(r.admitted.map(a=>a.securityId).sort(),[...ids].sort());
  const reasons=Object.fromEntries(r.rejected.map(x=>[x.isin,x.reason]));
  assert.equal(reasons.DE000TEST026,'PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422');
  // The search for "Test" finds TSTH1.DE, but the provider binds it to another ISIN: never used.
  assert.equal(r.rejected.find(x=>x.isin==='DE000TEST026').alternativeSearch.outcome,'ALTERNATIVE_SYMBOL_ISIN_NOT_PROVEN');
  assert.deepEqual(r.rejected.find(x=>x.isin==='DE000TEST026').alternativeSearch.checked,[{symbol:'TSTH1.DE',ok:true,isins:['DE000TEST075']}]);
  // A 422 symbol is retried through the provider's ticker search, bound by ISIN.
  assert.equal(r.admitted.find(a=>a.isin==='DE000TEST075').providerSymbol,'TSTH1.DE');assert.equal(r.admitted.find(a=>a.isin==='DE000TEST075').alternativeSymbol,true);
  assert.equal(r.run.alternatives.candidates,2);
  // Broad scope: a German issuer outside the indexes; thin trading and a foreign issuer stay out.
  assert.equal(reasons.DE000TEST067,'THIN_TRADING_CONTINUITY');assert.equal(reasons.LU000TEST080,'ISSUER_NOT_GERMAN_PER_GLEIF');
  // REIT: provider asset type ETF, admitted only through the ISIN-keyed exception.
  assert.equal(r.admitted.find(a=>a.isin===REIT).assetTypeException,'OPERATING_REIT_XETRA_CASH_SHARE_GLEIF_GENERAL_ENTITY');
  assert.equal(reasons.DE000TEST042,'NO_ACTIVE_XETRA_CASH_SHARE_LINE');
  assert.match(reasons.DE000TEST034,/CLOSE_CHART_BLOCKED|DISCOVER_ADMISSION_FAILED|INSUFFICIENT/);
  // The 3x break is never joined: only the suffix after it is published.
  assert.equal(r.admitted.find(a=>a.securityId==='ref_TSTB_DE_XETR').publishedFrom,'2024-06-04');
  const n=b.catalog.securities.length;
  // Hash chain, universe record and isolation of the written publication.
  const next=await R.loadBaseline(root,out),man=next.manifest;
  assert.equal(man.securityCount,n+K);assert.equal(next.catalog.securities.length,n+K);assert.equal(Object.keys(man.series).length,n+K);
  assert.equal(man.universe.reviewedBaseline,449);assert.equal(man.universe.securityCount,n+K);assert.deepEqual(man.universe.admitted.slice(-K).map(a=>a.securityId).sort(),[...ids].sort());
  assert.equal(man.publication.universe,n+K);assert.equal(man.publication.policy.maxBlocked,Math.floor((n+K)*0.05));
  assert.deepEqual(man.publication.blocked.map(x=>x.securityId),(b.manifest.publication?.blocked||[]).map(x=>x.securityId),'existing blocked entries stay as recorded');
  assert.deepEqual(man.refresh,b.manifest.refresh,'the refresh record is untouched');
  // Existing securities keep their order, prices and proofs; only index tags follow the membership file.
  assert.deepEqual(next.catalog.securities.slice(0,n).map(s=>s.securityId),b.catalog.securities.map(s=>s.securityId));
  for(const s of b.catalog.securities){const after=next.catalog.securities.find(x=>x.securityId===s.securityId);assert.equal(after.listings[0].discoverChart.pointsSha256,s.listings[0].discoverChart.pointsSha256);assert.equal(man.series[s.securityId].sha256,b.manifest.series[s.securityId].sha256);}
  const alv=next.catalog.securities.find(s=>s.securityId==='ref_ALV_DE_XETR');assert.deepEqual(alv.indexes.filter(i=>M.INDEXES.includes(i.index)),[{index:'DAX',asOf:m.asOf}]);
  for(const s of next.catalog.securities){const member=m.members.find(x=>x.isin===s.isin),tags=s.indexes.filter(i=>M.INDEXES.includes(i.index)).map(i=>i.index);assert.deepEqual(tags,member?M.INDEXES.filter(i=>member.indexes.includes(i)):[],s.securityId);}
  // Every new security passes the unchanged gate on its own, with authenticated proofs.
  for(const id of ids){const s=next.catalog.securities.find(x=>x.securityId===id),l=s.listings[0];
   assert.equal(Admission.evaluate(s,l,now).DISCOVER_ELIGIBLE,true,id);assert.deepEqual(l.discoverPublication,{status:'ADMITTED'});
   assert.equal(l.identityAdmission.localListingBasis,id==='ref_TSTF_DE_XETR'?'GERMAN_ISSUER_LISTED_ON_XETRA':'GERMAN_INDEX_MEMBER_LISTED_ON_XETRA',id);
   assert.deepEqual(l.identityAdmission.evidenceRefs.map(e=>e.kind),['AUTHENTICATED_PROVIDER_METADATA','OFFICIAL_CASH_SHARE_REFERENCE','OFFICIAL_LEGAL_ISSUER']);
   assert.equal(l.discoverChart.quoteBasis.sourceSha256,m.xetraReference.sha256);
   const long=JSON.parse(await readFile(join(out,'series-long',id+'.json'),'utf8'));assert.equal(sha(JSON.stringify(long.points)),l.discoverChart.ranges.MAX.pointsSha256);}
  assert.deepEqual(next.catalog.securities.find(s=>s.securityId==='ref_TSTB_DE_XETR').indexes,[{index:'MDAX',asOf:m.asOf},{index:'TecDAX',asOf:m.asOf}]);
  assert.equal(next.catalog.securities.find(s=>s.securityId==='ref_TSTE_DE_XETR').listings[0].identityAdmission.issuerCountry,'BG');
  assert.ok(next.catalog.securities.find(s=>s.securityId==='ref_TSTA_DE_XETR').listings[0].discoverChart.ranges['3Y']);
  assert.equal(next.catalog.securities.find(s=>s.securityId==='ref_TSTR_DE_XETR').listings[0].identityAdmission.assetTypeBasis,'OPERATING_REIT_XETRA_CASH_SHARE_GLEIF_GENERAL_ENTITY');
  assert.deepEqual(next.catalog.securities.find(s=>s.securityId==='ref_TSTF_DE_XETR').indexes,[]);
  assert.equal(man.admission.admitted.length,K);assert.equal(man.admission.rejected.length,5);assert.equal(man.admission.requests,calls.length);
  const text=await readFile(join(out,'catalog.json'),'utf8')+await readFile(join(out,'manifest.json'),'utf8');for(const secret of ['rawResponseId','test-key','access_key'])assert.ok(!text.includes(secret),secret);
  // A second admission over the new publication finds nothing new for the admitted ISINs.
  assert.deepEqual(A.admissionCandidates(m,next.catalog,{isins}).candidates.map(c=>c.member.isin).sort(),['DE000TEST026','DE000TEST034','DE000TEST067']);
  // The next daily refresh reproduces the new display windows (rule-calendar gate) and appends to them.
  const later=Calendar.sessions('XETR',new Date(Date.parse(now)+86400000).toISOString().slice(0,10),'2099-12-31')[0],refreshNow=new Date(Date.parse(later.close)+3600000).toISOString();
  const refreshTransport=async url=>{const u=new URL(url),symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),s=next.catalog.securities.find(x=>x.listings[0].providerSymbol===symbol&&x.listings[0].mic===mic);
   const close=JSON.parse(await readFile(join(out,'series',s.securityId+'.json'),'utf8')).points.at(-1)[1],days=Calendar.sessions(mic,from,to).filter(x=>Date.parse(x.close)<=Date.parse(refreshNow)).map(x=>x.date);
   const data=days.map((d,i)=>{const c=i===0?close:+(close*(1+i/1000)).toFixed(4);return {open:c,high:c,low:c,close:c,volume:1000,name:s.name,exchange_code:mic,asset_type:'Stock',price_currency:s.listings[0].currency.toLowerCase(),symbol,exchange:mic,date:d+'T00:00:00+0000'};});
   return {status:200,headers:{get:()=>null},text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};};
  const out2=join(tmp,'second/discover/data/europe'),rr=await R.refreshPublication({delistingNoticesPath:null,root,out:out2,baselineDir:out,privateDir:join(priv,'refresh'),now:refreshNow,apiKey:'test-key',fetchImpl:refreshTransport,sleep:async()=>{}});
  assert.equal(rr.failure,null);assert.equal(rr.universe,n+K);
  // (held securities are not rewritten into a separate output directory, so read the bound catalog directly)
  const after={manifest:JSON.parse(await readFile(join(out2,'manifest.json'),'utf8')),catalog:JSON.parse(await readFile(join(out2,'catalog.json'),'utf8'))};Isolation.verify(after.manifest,after.catalog,sha);assert.equal(after.manifest.securityCount,n+K);assert.deepEqual(after.manifest.universe,man.universe);
  for(const id of ids){const s=after.catalog.securities.find(x=>x.securityId===id);assert.ok(s.listings[0].discoverChart.lastDate>next.catalog.securities.find(x=>x.securityId===id).listings[0].discoverChart.lastDate,id+' refreshed');}
 }finally{await rm(tmp,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});

test('isolation: the universe record is bound and never below the reviewed baseline',()=>{
 const hash=x=>sha(x),ids=n=>Array.from({length:n},(_,i)=>'ref_U'+String(i).padStart(3,'0')),cat=n=>({securities:ids(n).map(id=>({securityId:id,listings:[{discoverPublication:{status:'ADMITTED'}}]}))});
 const man=(n,universe)=>({securityCount:n,...(universe===undefined?{}:{universe}),publication:Isolation.build([],'2026-12-19T10:00:00.000Z',hash,[],[],n)});
 const rec=n=>({version:Isolation.UNIVERSE_VERSION,reviewedBaseline:449,securityCount:n,admitted:ids(n).slice(449).map(securityId=>({securityId}))});
 assert.equal(Isolation.verify(man(449),cat(449),hash).admitted.length,449);
 assert.equal(Isolation.verify(man(500,rec(500)),cat(500),hash).admitted.length,500);
 assert.throws(()=>Isolation.verify(man(500),cat(500),hash),/PUBLISHED_UNIVERSE_SET_REQUIRED/,'a larger universe needs its record');
 assert.throws(()=>Isolation.verify(man(500,{...rec(500),admitted:rec(500).admitted.slice(1)}),cat(500),hash),/PUBLISHED_UNIVERSE_RECORD_INVALID/);
 assert.throws(()=>Isolation.verify(man(500,rec(500)),cat(499),hash),/PUBLISHED_UNIVERSE_SET_REQUIRED/);
 assert.throws(()=>Isolation.build([],'2026-12-19T10:00:00.000Z',hash,[],[],448),/PUBLISHED_UNIVERSE_SET_REQUIRED/);
 assert.equal(Isolation.maxBlockedFor(449),22);assert.equal(Isolation.maxBlockedFor(700),35);
});

test('the asset-type exception is keyed by ISIN and needs an index member with a Xetra cash share and a GLEIF general entity',()=>{
 const m={isin:HAMBORNER,indexes:['SDAX'],xetra:{instrumentType:'CS'},issuer:{category:'GENERAL'}};
 assert.ok(A.assetTypeException(m,['ETF']));
 assert.equal(A.assetTypeException({...m,isin:'DE000TEST018'},['ETF']),null);
 assert.equal(A.assetTypeException({...m,issuer:{category:'FUND'}},['ETF']),null);
 assert.equal(A.assetTypeException({...m,xetra:{instrumentType:'ETF'}},['ETF']),null);
 assert.equal(A.assetTypeException({...m,indexes:[]},['ETF']),null);
 assert.equal(A.assetTypeException(m,['ETF','FUND']),null);
});

test('index review: DAX/MDAX/SDAX follow the Xetra product group of the own ISIN; other share classes of a member are no members',()=>{
 const row=(isin,group,instrument=isin)=>({isin,mic:'XETR',productStatus:'Active',instrumentStatus:'Active',instrumentType:'CS',productGroup:group,instrument});
 const rows=[row('DE000TEST018','MDAX'),row('DE000TEST026','DEUTSCHLAND'),row('DE000TEST034','SDAX'),row('DE000TEST059','SDAX'),row('DE000TEST067','SDAX')];
 const leis={DE000TEST018:'L1',DE000TEST026:'L2',DE000TEST034:'L3',DE000TEST059:'L3',DE000TEST067:'L4'};
 const r=M.reviewIndexMembership([{isin:'DE000TEST018',name:'A',indexes:['SDAX','TecDAX']},{isin:'DE000TEST026',name:'B',indexes:['SDAX']},{isin:'DE000TEST034',name:'C',indexes:['SDAX']}],rows,isin=>({lei:leis[isin],legalName:'N'+isin}));
 assert.deepEqual(r.members.map(m=>[m.isin,m.indexes]),[['DE000TEST018',['MDAX','TecDAX']],['DE000TEST034',['SDAX']],['DE000TEST067',['SDAX']]]);
 assert.deepEqual(r.removed.map(x=>x.isin),['DE000TEST026']);
 assert.deepEqual(r.otherClasses.map(x=>x.isin),['DE000TEST059']);
 assert.ok(M.SECONDARY_LINE.test('NAGARRO SE  NA O.N.Z.VK.')&&M.SECONDARY_LINE.test('BRANICKS GROUP AG NA JGE')&&M.SECONDARY_LINE.test('TUI AG N.NA O.N.')&&!M.SECONDARY_LINE.test('HAMBORNER REIT AG NA O.N.'));
});

test('trading continuity counts sessions without a close over the trailing 20 XETR sessions',()=>{
 const now='2026-12-18T20:00:00.000Z',days=Calendar.sessions('XETR','2026-06-01','2026-12-18').map(x=>x.date),pts=days.map(d=>[d,1]);
 assert.equal(A.tradingContinuity(pts,'XETR',now).ok,true);
 const gap=pts.filter((_,i)=>i<pts.length-10||i>pts.length-7);assert.equal(A.tradingContinuity(gap,'XETR',now).maxGapSessions,4);assert.equal(A.tradingContinuity(gap,'XETR',now).ok,false);
 // An older gap outside the window (e.g. a provider gap of 12 sessions two months ago) does not count.
 const old=pts.filter((_,i)=>i<pts.length-60||i>=pts.length-48);assert.equal(A.tradingContinuity(old,'XETR',now).ok,true);
});

test('a symbol the previous admission run saw rejected with HTTP 422 is not requested again without an explicit ISIN list',async()=>{
 const b=await base(),m=syntheticMembers(),reason='PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422';
 const manifest={admission:{evaluatedAt:'2026-12-19T22:00:00.000Z',rejected:[{isin:'DE000TEST026',providerSymbol:'TSTC.DE',reason},{isin:'DE000TEST034',providerSymbol:'TSTD.DE',reason:'CLOSE_CHART_BLOCKED'}]}};
 const known=A.knownInvalidCandidates(manifest);assert.deepEqual([...known.keys()],['DE000TEST026']);
 const r=A.admissionCandidates(m,b.catalog,{knownInvalid:known});
 assert.ok(!r.candidates.some(c=>c.member.isin==='DE000TEST026'));assert.ok(r.candidates.some(c=>c.member.isin==='DE000TEST034'));
 assert.deepEqual(r.skipped.filter(x=>x.isin==='DE000TEST026').map(x=>[x.reason,x.notRequested,x.lastProbedAt]),[[reason,true,'2026-12-19T22:00:00.000Z']]);
});
