// Europa-Aufnahme der Leitindex-Mitglieder ausserhalb von Xetra (Owner 20.12.2026)
// und Symbolumstellung der Pariser Titel mit HTTP 422. Nur synthetischer
// Marketstack-Transport (kein Netz); Ausgaben in ein Temp-Verzeichnis.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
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
const B=await import(join(root,'scripts/marketstack/europe-blue-chip-members.mjs'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const members=JSON.parse(await readFile(join(root,'providers/marketstack/europe-index-members.json'),'utf8'));
// Eingefrorene Veroeffentlichung vor der Pariser Umstellung (fixtures/europe-before-paris-migration): live ist MC.PA seit
// Lauf 50713021473 auf MC.XPAR umgestellt, es gibt keinen Umstellungskandidaten mehr.
const FROZEN=mountEuropeBeforeParisMigration();after(FROZEN.cleanup);
let baseline;const base=async()=>baseline??=await R.loadBaseline(root,FROZEN.dir);
const runNow=b=>new Date(Date.parse(b.manifest.generatedAt)+60000).toISOString();
const LVMH='FR0000121014';

/** Synthetische Mitgliederdatei (keine echten ISINs ausser LVMH fuer die Index-Kennzeichnung). */
function blueFile(){
 const issuer=(isin,legalName,country)=>({lei:('TEST'+isin+'00000000').slice(0,20),isin,legalName,jurisdiction:country,country,legalAddressCountry:country,entityStatus:'ACTIVE',registrationStatus:'ISSUED',otherNames:[],headquartersCountry:country,category:'GENERAL',basis:'GLEIF_ISIN_LEI_MAPPING',recordSha256:sha(isin)});
 const mk=(isin,name,mic,symbol,indexes,{binding='PROVIDER_ISIN_MATCH',providerIsin=isin,country=isin.slice(0,2)}={})=>({isin,name,indexes,scope:B.EUROPE_SCOPE,
  listing:{mic,providerSymbol:symbol,currency:B.EUROPE_VENUES[mic].currency,...(B.EUROPE_VENUES[mic].quoteUnitScale?{quoteUnitScale:B.EUROPE_VENUES[mic].quoteUnitScale}:{}),providerIsin,providerName:name,binding},
  issuer:issuer(isin,name,country),nameCheck:'AGREES',resolution:'RESOLVED'});
 return {schema:B.SCHEMA,asOf:'2026-12-20',sources:Object.keys(B.EUROPE_INDEXES).map(index=>({index,url:'https://example.invalid/'+encodeURIComponent(index),sha256:sha(index),retrievedAt:'2026-12-20T05:24:30Z'})),
  members:[mk('FI000TEST011','Testi Oyj','XHEL','TSTI.HE',['OMXH25']),
   mk('GB000TEST012','Test Pence plc','XLON','TSTP.L',['FTSE 100']),
   mk('GB000TEST013','Test Noisin plc','XLON','TSTN.L',['FTSE 100'],{binding:'PROVIDER_NO_ISIN_NAME_MATCH',providerIsin:null}),
   mk('IT000TEST014','Test Altro S.p.A.','XMIL','TSTA.MI',['FTSEMIB']),
   mk('BM000TEST015','Test Bermuda Ltd','XOSL','TSTB.OL',['OBX']),
   mk('PT000TEST016','Teste SGPS','XLIS','TSTL.LS',['PSI']),
   {isin:'IE000TEST017',name:'Test Dublin plc',indexes:['ISEQ 20'],scope:B.EUROPE_SCOPE,resolution:'MARKETSTACK_NO_EOD_FOR_EURONEXT_DUBLIN'},
   {isin:LVMH,name:'LVMH',indexes:['EURO STOXX 50','CAC 40'],scope:B.EUROPE_SCOPE,published:'ref_MC_PA_XPAR',resolution:'PUBLISHED'}]};
}
// Anbieter-Metadaten je Symbol (/tickers/{symbol}); TSTA.MI meldet eine andere ISIN.
const TICKERS={'TSTI.HE':{isin:'FI000TEST011',mic:'XHEL',name:'Testi Oyj'},'TSTP.L':{isin:'GB000TEST012',mic:'XLON',name:'Test Pence plc'},'TSTN.L':{isin:null,mic:'XLON',name:'Test Noisin plc'},
 'TSTA.MI':{isin:'IT000OTHER99',mic:'XMIL',name:'Test Altro S.p.A.'},'TSTL.LS':{isin:'PT000TEST016',mic:'XLIS',name:'Teste SGPS'},'MC.XPAR':{symbol:'MC.PA',isin:LVMH,mic:'XPAR',name:'LVMH Moet Hennessy Louis Vuitton SE'}};
const CURRENCY={'TSTP.L':'GBX','TSTN.L':'GBX'};

function transport(now,calls,published=null){
 let n=0;
 return async url=>{
  const u=new URL(url);n++;const headers={'x-increment-usage':'1','x-quota-limit':'100000','x-quota-remaining':String(90000-n)},h={get:k=>headers[k.toLowerCase()]??null};
  if(/\/tickers\//.test(u.pathname)){const sym=decodeURIComponent(u.pathname.split('/').pop()),t=TICKERS[sym];calls.push('tickers:'+sym);
   return t?{status:200,headers:h,text:async()=>JSON.stringify({name:t.name,symbol:t.symbol??sym,isin:t.isin,stock_exchange:{mic:t.mic}})}:{status:404,headers:h,text:async()=>JSON.stringify({error:{code:'not_found'}})};}
  const symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),limit=Number(u.searchParams.get('limit')),offset=Number(u.searchParams.get('offset')||0);
  calls.push('eod:'+symbol+'@'+mic+':'+from);
  // Symbolumstellung: das neue Symbol meldet die veroeffentlichten Schluesse der Ueberlappung, danach neue Tage.
  const pub=published?.get(symbol);
  if(pub){const last=pub.at(-1),rows=[...pub.filter(p=>p[0]>=from&&p[0]<=to),...Calendar.sessions(mic,last[0],to).filter(x=>x.date>last[0]&&Date.parse(x.close)<=Date.parse(now)).map((x,i)=>[x.date,+(last[1]*(1+(i+1)/2000)).toFixed(2)])];
   const data=rows.map(([d,c])=>({open:c,high:c,low:c,close:c,volume:1000,name:symbol,exchange_code:mic,asset_type:'Stock',price_currency:'eur',symbol,exchange:mic,date:d+'T00:00:00+0000'}));
   return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit,offset,count:data.length,total:data.length},data})};}
  const days=Calendar.sessions(mic,from>'2022-01-01'?from:'2022-01-01',to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date);
  const all=days.map((d,i)=>{const c=+(40*(1+i/4000)).toFixed(4);return {open:c,high:c,low:c,close:c,volume:1000,adj_close:c,split_factor:1,dividend:0,name:symbol,exchange_code:mic,asset_type:'Stock',price_currency:(CURRENCY[symbol]||(mic==='XOSL'?'NOK':'EUR')).toLowerCase(),symbol,exchange:mic,date:d+'T00:00:00+0000'};});
  const data=all.slice(offset,offset+limit);
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit,offset,count:data.length,total:all.length},data})};
 };
}

test('neue Handelsplaetze haben exakte Regelkalender (London mit Ersatzfeiertagen und Halbtagen)',()=>{
 const s=(mic,from,to)=>Calendar.sessions(mic,from,to).map(x=>x.date);
 // 26.12.2026 ist ein Samstag: Boxing Day wird am Montag, 28.12., nachgeholt.
 assert.ok(!s('XLON','2026-12-21','2026-12-31').includes('2026-12-28'));
 assert.equal(Calendar.sessions('XLON','2026-12-24','2026-12-24')[0].close,'2026-12-24T12:30:00+00:00');
 assert.ok(!s('XLON','2027-05-01','2027-05-31').includes('2027-05-03'),'Early May bank holiday');
 assert.ok(!s('XLON','2027-05-01','2027-05-31').includes('2027-05-31'),'Spring bank holiday');
 assert.ok(!s('XHEL','2027-01-01','2027-01-10').includes('2027-01-06'),'Loppiainen');
 assert.ok(!s('XOSL','2027-05-17','2027-05-17').length,'Grunnlovsdag');
 assert.ok(s('XLIS','2027-06-10','2027-06-10').length,'Lissabon handelt an Feiertagen ausserhalb des Euronext-Kalenders');
 for(const mic of ['XLON','XHEL','XOSL','XLIS'])assert.ok(B.EUROPE_VENUES[mic]&&Calendar.RULES[mic],mic);
 assert.equal(B.EUROPE_VENUES.XLON.currency,'GBX');assert.deepEqual(B.EUROPE_VENUES.XLON.quoteUnitScale,{unit:'GBX',currency:'GBP',divisor:100});
});

test('Kandidaten: nur bestaetigte Bindungen, europaeischer Sitz, nicht bediente Handelsplaetze bleiben draussen',async()=>{
 const b=await base(),blue=blueFile(),{candidates,skipped}=A.admissionCandidates(members,b.catalog,{blue,isins:blue.members.map(m=>m.isin)});
 assert.deepEqual(candidates.map(c=>c.symbol),['FI000TEST011','GB000TEST012','GB000TEST013','IT000TEST014','PT000TEST016'].map(i=>blue.members.find(m=>m.isin===i).listing.providerSymbol));
 const hel=candidates[0];assert.deepEqual([hel.securityId,hel.listingId,hel.mic],['ref_TSTI_HE_XHEL','marketstack:XHEL:TSTI.HE','XHEL']);
 const why=Object.fromEntries(skipped.map(x=>[x.isin,x.reason]));
 assert.equal(why.BM000TEST015,'ISSUER_DOMICILE_OUTSIDE_EUROPE:BM');assert.equal(why['IE000TEST017'],'MARKETSTACK_NO_EOD_FOR_EURONEXT_DUBLIN');
 // Pariser Titel mit HTTP 422: Umstellung auf das Symbol mit MIC, Identitaet bleibt.
 const mig=A.migrationCandidates(b.manifest,b.catalog,{want:new Set([LVMH])});
 assert.deepEqual(mig.map(m=>[m.securityId,m.migration.from,m.symbol,m.listingId]),[['ref_MC_PA_XPAR','MC.PA','MC.XPAR','marketstack:XPAR:MC.PA']]);
 assert.equal(A.migrationCandidates(b.manifest,b.catalog).length,(b.manifest.refresh.preExcluded||[]).filter(x=>x.mic!=='XETR').length);
 // Bindungsurteil aus /tickers.
 const v=(c,row)=>A.bindingVerdict(c,{ok:true,observations:[{normalized:{providerTicker:c.symbol,providerExchange:row.mic,isin:row.isin,name:row.name}}]});
 assert.equal(v(candidates[0],TICKERS['TSTI.HE']).ok,true);
 assert.equal(v(candidates[3],TICKERS['TSTA.MI']).reason,'PROVIDER_ISIN_DIFFERS');
 assert.equal(v(candidates[2],{...TICKERS['TSTN.L'],name:'Ganz Andere plc'}).reason,'PROVIDER_NAME_DIFFERS_FROM_ISSUER');
 assert.equal(v(candidates[0],{...TICKERS['TSTI.HE'],mic:'XSTO'}).reason,'PROVIDER_MIC_DIFFERS');
});

test('Aufnahme: neue MICs mit Kalender, London in Pence, Paris umgestellt; die naechste Aktualisierung fuehrt alle fort',async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'eu-blue-')),out=join(tmp,'discover/data/europe'),priv=await mkdtemp(join(tmpdir(),'eu-blue-private-'));
 try{
  const b=await base(),now=runNow(b),blue=blueFile(),bluePath=join(tmp,'blue.json'),membersPath=join(tmp,'members.json'),calls=[];
  await writeFile(bluePath,JSON.stringify(blue));await writeFile(membersPath,JSON.stringify(members));
  const isins=[...blue.members.map(m=>m.isin)];
  const dry=await A.admitPublication({root,baselineDir:FROZEN.dir,out,membersPath,blueChipPath:bluePath,now,isins,dryRun:true});
  assert.equal(dry.plan.candidates.length,6);assert.equal(dry.plan.bindingChecks,6);assert.equal(dry.plan.worstCaseCredits,6+5*6+2,'a migration requests at most two pages of its append window');
  assert.deepEqual(dry.plan.rehearsal,{migrations:1,passed:1,failed:[],provider:'NONE_SIMULATED_PUBLISHED_CLOSES'});
  // Index tags of the published security (the committed catalog is retagged by every admission run).
  const mcIndexes=(b.catalog.securities.find(x=>x.securityId==='ref_MC_PA_XPAR').indexes||[]).map(i=>typeof i==='string'?i:i.index);
  assert.deepEqual(dry.plan.candidates[0],{isin:LVMH,securityId:'ref_MC_PA_XPAR',providerSymbol:'MC.XPAR',mic:'XPAR',indexes:mcIndexes,migratedFrom:'MC.PA'});
  const r=await A.admitPublication({root,baselineDir:FROZEN.dir,out,membersPath,blueChipPath:bluePath,now,isins,apiKey:'test-key',fetchImpl:transport(now,calls,new Map([['MC.XPAR',b.long.get('ref_MC_PA_XPAR').points]])),privateDir:join(priv,'run'),sleep:async()=>{}});
  assert.equal(r.failure,null);
  const ids=['ref_TSTI_HE_XHEL','ref_TSTP_L_XLON','ref_TSTN_L_XLON','ref_TSTL_LS_XLIS'];
  assert.deepEqual(r.admitted.map(a=>a.securityId).sort(),[...ids].sort());
  assert.deepEqual(r.migrated.map(a=>[a.securityId,a.providerSymbol,a.migratedFrom]),[['ref_MC_PA_XPAR','MC.XPAR','MC.PA']]);
  assert.deepEqual(r.calendarAdded,['XHEL','XLIS','XLON'].filter(mic=>!b.calendar.calendars[mic]),'only MICs new to the publication');
  const rej=Object.fromEntries(r.rejected.map(x=>[x.isin,x.reason]));
  assert.equal(rej.IT000TEST014,'PROVIDER_BINDING_NOT_CONFIRMED:PROVIDER_ISIN_DIFFERS');
  assert.ok(!calls.some(c=>c.startsWith('eod:TSTA.MI')),'no history request without a confirmed binding');
  assert.ok(calls.includes('eod:TSTI.HE@XHEL:2010-01-01'),'European history from 2010');
  assert.deepEqual(calls.filter(c=>c.startsWith('eod:MC.XPAR')),['eod:MC.XPAR@XPAR:'+A.migrationWindow(b.long.get('ref_MC_PA_XPAR')).from],'a migration requests only its append window, never the history');
  const next=await R.loadBaseline(root,out),man=next.manifest,n=b.catalog.securities.length;
  assert.equal(next.catalog.securities.length,n+ids.length);assert.equal(man.universe.securityCount,n+ids.length);
  // Kalender: veroeffentlichte MICs unveraendert, neue MICs mit Regelkalender.
  for(const [mic,c] of Object.entries(b.calendar.calendars))assert.deepEqual(next.calendar.calendars[mic],c,mic);
  for(const mic of ['XHEL','XLIS','XLON'])assert.ok(next.calendar.calendars[mic].sessions.length>40,mic);
  for(const id of ids){const s=next.catalog.securities.find(x=>x.securityId===id),l=s.listings[0];
   assert.equal(Admission.evaluate(s,l,now).DISCOVER_ELIGIBLE,true,id);assert.deepEqual(l.discoverPublication,{status:'ADMITTED'});
   assert.equal(l.identityAdmission.localListingBasis,'EUROPEAN_INDEX_MEMBER_ON_HOME_VENUE');
   assert.deepEqual(l.identityAdmission.evidenceRefs.map(e=>e.kind),['AUTHENTICATED_PROVIDER_METADATA','INDEX_CONSTITUENT_REFERENCE','OFFICIAL_LEGAL_ISSUER']);
   assert.equal(l.discoverChart.quoteBasis.kind,'PROVIDER_EXPLICIT_QUOTE_CURRENCY');assert.ok(l.discoverChart.firstDate>='2022-01-01');}
  const pence=next.catalog.securities.find(x=>x.securityId==='ref_TSTP_L_XLON');
  assert.equal(pence.listings[0].currency,'GBX');assert.deepEqual(pence.listings[0].quoteUnitScale,{unit:'GBX',currency:'GBP',divisor:100});assert.equal(pence.listings[0].country,'GB');
  assert.deepEqual(pence.indexes,[{index:'FTSE 100',asOf:'2026-12-20'}]);
  // Paris: gleiche Identitaet, neues Anbietersymbol, wieder mit Kurs.
  const mc=next.catalog.securities.find(x=>x.securityId==='ref_MC_PA_XPAR'),old=b.catalog.securities.find(x=>x.securityId==='ref_MC_PA_XPAR'),l=mc.listings[0];
  assert.deepEqual([mc.ticker,mc.name,mc.instrumentId,mc.companyId,l.listingId,l.providerSymbol],[old.ticker,old.name,old.instrumentId,old.companyId,old.listings[0].listingId,'MC.XPAR']);
  assert.deepEqual(mc.logo,old.logo);assert.deepEqual(mc.indexes,[{index:'EURO STOXX 50',asOf:'2026-12-20'},{index:'CAC 40',asOf:'2026-12-20'}]);
  assert.equal(Admission.evaluate(mc,l,now).DISCOVER_ELIGIBLE,true);assert.deepEqual(l.discoverPublication,{status:'ADMITTED'});
  assert.equal(l.identityAdmission.symbolMigration.from,'MC.PA');assert.ok(l.aliases.includes('MC.PA')&&l.aliases.includes('MC.XPAR'));
  assert.ok(!man.refresh.preExcluded.some(x=>x.securityId==='ref_MC_PA_XPAR'));assert.ok(!man.publication.blocked.some(x=>x.securityId==='ref_MC_PA_XPAR'));
  assert.equal(man.refresh.preExcluded.length,b.manifest.refresh.preExcluded.length-1);
  assert.ok(!man.universe.admitted.some(a=>a.securityId==='ref_MC_PA_XPAR'),'a migration is no admission');
  assert.equal(man.admission.europeMembersSource.asOf,'2026-12-20');
  Isolation.verify(man,next.catalog,sha);
  // Die naechste Aktualisierung baut die Kalender aus dem Katalog und fuehrt alle neuen Titel fort.
  const later=Calendar.sessions('XETR',new Date(Date.parse(now)+86400000).toISOString().slice(0,10),'2099-12-31')[0],refreshNow=new Date(Date.parse(later.close)+3600000).toISOString();
  const refreshTransport=async url=>{const u=new URL(url),symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),s=next.catalog.securities.find(x=>x.listings[0].providerSymbol===symbol&&x.listings[0].mic===mic);
   const close=JSON.parse(await readFile(join(out,'series',s.securityId+'.json'),'utf8')).points.at(-1)[1],days=Calendar.sessions(mic,from,to).filter(x=>Date.parse(x.close)<=Date.parse(refreshNow)).map(x=>x.date);
   const data=days.map((d,i)=>{const c=i===0?close:+(close*(1+i/1000)).toFixed(4);return {open:c,high:c,low:c,close:c,volume:1000,name:s.name,exchange_code:mic,asset_type:'Stock',price_currency:s.listings[0].currency.toLowerCase(),symbol,exchange:mic,date:d+'T00:00:00+0000'};});
   return {status:200,headers:{get:()=>null},text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};};
  const out2=join(tmp,'second/discover/data/europe'),rr=await R.refreshPublication({delistingNoticesPath:null,root,out:out2,baselineDir:out,privateDir:join(priv,'refresh'),now:refreshNow,apiKey:'test-key',fetchImpl:refreshTransport,sleep:async()=>{}});
  assert.equal(rr.failure,null);
  const after=JSON.parse(await readFile(join(out2,'catalog.json'),'utf8'));
  for(const id of [...ids,'ref_MC_PA_XPAR']){const s=after.securities.find(x=>x.securityId===id);assert.ok(s.listings[0].discoverChart.lastDate>next.catalog.securities.find(x=>x.securityId===id).listings[0].discoverChart.lastDate,id+' refreshed');}
 }finally{await rm(tmp,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});
