// Europe Discover refresh: append-only Close refresh over a hash-bound projection.
// Synthetic transport only; outputs go to a temp dir.
//
// Ausgangsstand der Szenario-Tests ist der EINGEFRORENE Stand (scripts/marketstack/tests/fixtures/europe-before-paris-migration),
// nicht die Live-Veroeffentlichung (25.12.2026). Diese Datei laeuft im Abend-Refresh als Tor vor dem Commit; auf dem Live-Stand
// hing ihr Ergebnis davon ab, was der Lauf gerade geschrieben hatte, und an welchem Kalendertag:
//   - Lauf 51445783669 (23.12.): runDate = letzter Schluss + 10 Tage lag hinter Weihnachten/Neujahr, nur 3 Sitzungen, das
//     Frischetor sperrte keinen gehaltenen Titel ("Missing expected rejection");
//   - Laeufe 50737568037, 50906906246, 51010363857 (21./22.12.): Tageswerte bzw. gemischte Schlusstage im frischen Stand;
//   - ausserhalb der Feiertage waeren die nicht angefragten Fiscal-Titel zu runDate aelter als 7 Sitzungen und damit gesperrt.
// Mit dem eingefrorenen Stand sind Ausgangsdaten und Laufdatum fest; die Uhr und der Live-Stand aendern das Ergebnis nicht.
// Am Live-Stand bleiben nur die zwei Pruefungen, die ihn meinen: Kalender = Regelwerk, und (opt-in) Abdeckung zur echten Uhr.
import "../../scripts/quant/lib/frozen-data.mjs"; /* eingefrorener Datenstand (scripts/quant/lib/frozen-data.mjs, 22.11.2026) */
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const Calendar=require('../europe-exchange-calendar.js'),Sessions=require('../europe-session-proof.js'),Admission=require('../europe-discover-eligibility.js'),Market=require('../europe-market-data.js'),Isolation=require('../europe-publication-isolation.js');
const root=new URL('../../',import.meta.url).pathname;
const R=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const {mountEuropeBeforeParisMigration}=await import(join(root,'scripts/marketstack/tests/fixtures/europe-before-paris-migration/mount.mjs'));
const NOW='2026-11-03T18:00:00.000Z'; // dry-run only
const fx=mountEuropeBeforeParisMigration(),FX=fx.dir;after(()=>fx.cleanup());
let baseline;
async function base(){return baseline??=await R.loadBaseline(root,FX);}

/** Synthetic Marketstack /eod transport: overlap row with the published close
 * plus one row per completed session; values are test fixtures only. */
function transport(catalog,{now=NOW,conflict=new Set(),skipDates=new Map(),jump=new Set(),dir=FX}={}){
 const last=new Map(catalog.securities.map(s=>[s.listings[0].providerSymbol+'@'+s.listings[0].mic,s]));
 return async url=>{
  const u=new URL(url),symbol=u.searchParams.get('symbols'),mic=u.searchParams.get('exchange'),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to'),s=last.get(symbol+'@'+mic);
  const series=JSON.parse(await readFile(join(dir,'series',s.securityId+'.json'),'utf8')),close=series.points.at(-1)[1];
  const days=Calendar.sessions(mic,from,to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date).filter(d=>!(skipDates.get(s.securityId)||[]).includes(d));
  const data=days.map((d,i)=>{const c=d===from?(conflict.has(s.securityId)?close+1:close):+(close*(jump.has(s.securityId)&&i===days.length-1?3:1+i/1000)).toFixed(4);
   return {open:+(c*0.995).toFixed(4),high:+(c*1.01).toFixed(4),low:+(c*0.98).toFixed(4),close:c,volume:1000,adj_close:c,split_factor:1,dividend:0,name:s.name,exchange_code:mic,asset_type:'Stock',price_currency:s.listings[0].currency.toLowerCase(),symbol,exchange:mic,date:d+'T00:00:00+0000'};});
  return {status:200,headers:{get:()=>null},text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};
 };
}

test('rule calendar reproduces the reviewed October 2026 exchange_calendars schedule exactly',async()=>{
 // SHA-256 of the reviewed exchange_calendars 4.13.2 sessions (all ten MICs,
 // 2026-10-01..2026-10-30) published on 2026-10-10.
 const mics=['XAMS','XBRU','XCSE','XETR','XMAD','XMIL','XPAR','XSTO','XSWX','XWBO'];
 const generated=Object.fromEntries(mics.map(m=>[m,Calendar.sessions(m,'2026-10-01','2026-10-30')]));
 assert.equal(createHash('sha256').update(JSON.stringify(generated)).digest('hex'),'ccf785e171efb51c9bc57b35a842a12337a3c55a2089e294ccc05c6bfa9e6787');
 const pub=JSON.parse(await readFile(join(root,'discover/data/europe/calendar.json'),'utf8'));
 for(const [mic,c]of Object.entries(pub.calendars))assert.deepEqual(Calendar.sessions(mic,c.coverageFrom,c.coverageTo),c.sessions,mic);
 assert.deepEqual(Calendar.sessions('XWBO','2026-10-26','2026-10-26'),[]);
 assert.equal(Calendar.sessions('XSTO','2026-10-30','2026-10-30')[0].close,'2026-10-30T12:00:00+00:00');
 assert.equal(Calendar.sessions('XETR','2026-10-26','2026-10-26')[0].close,'2026-10-26T16:30:00+00:00');
 assert.deepEqual(Calendar.sessions('XETR','2026-12-24','2026-12-31').map(x=>x.date),['2026-12-28','2026-12-29','2026-12-30']);
});

test('publication window is derived from data and run date, so it can never silently expire',async()=>{
 for(const run of ['2026-11-03','2027-06-15','2031-01-06','2040-02-29']){
  const w=Calendar.publicationWindow(['2026-10-09',run],run);
  assert.ok(w.coverageTo>run&&w.coverageFrom<'2026-10-09',run);
  for(const mic of Object.keys(Calendar.RULES))assert.ok(Calendar.sessions(mic,run,w.coverageTo).length>40,mic+' '+run);
 }
 // No fixed calendar dates in the producer or the calendar rules.
 for(const file of ['scripts/marketstack/europe-discover-refresh.mjs','core/europe-exchange-calendar.js','scripts/marketstack/europe-discover-publication.mjs']){
  const src=await readFile(join(root,file),'utf8');
  assert.deepEqual(src.match(/['"]20\d\d-\d\d-\d\d['"]/g)||[],[],file+' must not contain a hard-coded calendar date');
 }
});

test('the published calendar keeps every listing evaluable today (coverage must not be exhausted)',{skip:process.env.EUROPE_LIVE_CALENDAR_CHECK!=='1'&&'opt-in: EUROPE_LIVE_CALENDAR_CHECK=1 checks the committed data against the wall clock'},async()=>{
 const b=await R.loadBaseline(root); // Live-Stand, bewusst: nur mit EUROPE_LIVE_CALENDAR_CHECK=1
 // The browser runs this on every Europe route; it must not throw.
 assert.doesNotThrow(()=>Sessions.refreshCatalog(b.catalog,b.calendar,{now:new Date().toISOString()}),'calendar coverage exhausted: run the Europe refresh');
});

test('dry run estimates one request and one reserved credit per listing, within the cap',async()=>{
 const out=await mkdtemp(join(tmpdir(),'eu-refresh-'));
 try{const b=await base(),now=runDate(b),r=await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,now,dryRun:true,reprobeKnownInvalid:true});
  // Fiscal-Titel (zweiter Preisweg) fragt der Marketstack-Refresh nie an.
  const N=b.catalog.securities.length,F=b.catalog.securities.filter(R.isFiscalCloseSource).length;assert.equal(r.listings,N-F);assert.equal(r.plan.requests,N-F);assert.equal(r.plan.credits,N-F);assert.ok(r.plan.worstCaseCredits<=R.REFRESH_LIMITS.hardCap);
  // Default: known-invalid provider symbols from the last refresh are not requested.
  const known=R.knownInvalidSymbols(b.manifest,b.catalog),d=await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,now,dryRun:true});
  assert.equal(d.plan.requests,N-F-known.filter(k=>!b.catalog.securities.some(x=>x.securityId===k.securityId&&R.isFiscalCloseSource(x))).length);assert.equal(d.plan.excluded,known.length);assert.deepEqual(d.preExcluded,known);
 }finally{await rm(out,{recursive:true,force:true});}
});

// Run date derived from the frozen baseline: ten calendar days after its newest session, 18:00 UTC. With the frozen
// baseline this is one fixed instant (no wall clock, no live data); core/tests/europe-refresh-frozen-baseline.test.mjs pins it.
/** Securities whose published 1Y display window is blocked by the unchanged
 * continuity gate (an unresolved or re-accepted price break with fewer safe
 * sessions after it than POLICY.minimumSafeObservations, 09.12.2026). A clean
 * synthetic tail may or may not lift them; the tests accept exactly one other
 * outcome for them: BLOCKED with UNSAFE_DISPLAY_CONTINUITY. */
const unsafeDisplay=b=>new Set(b.catalog.securities.filter(s=>s.listings[0].discoverDisplay?.ranges?.['1Y']?.chartStatus==='CHART_BLOCKED').map(s=>s.securityId));
const stillUnsafe=(blocked,exempt)=>blocked.filter(x=>exempt.has(x.securityId)&&x.reasonCode==='UNSAFE_DISPLAY_CONTINUITY');
function runDate(b){const last=b.catalog.securities.map(x=>x.listings[0].discoverChart.lastDate).sort().at(-1);return new Date(Date.parse(last)+10*86400000).toISOString().slice(0,10)+'T18:00:00.000Z';}

test('a listing that cannot be refreshed is published as BLOCKED with its reason; all other listings must each pass every gate',async()=>{
 const b=await base(),now=runDate(b),out=await mkdtemp(join(tmpdir(),'eu-refresh-')),priv=await mkdtemp(join(tmpdir(),'eu-refresh-private-')),report=join(out,'..',out.split('/').pop()+'-report.json');
 const exempt=unsafeDisplay(b),conflict=b.catalog.securities.find(s=>s.listings[0].mic==='XAMS'&&!exempt.has(s.securityId)).securityId;
 try{
  const r=await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,privateDir:join(priv,'run'),now,apiKey:'test-key',reprobeKnownInvalid:true,reportPath:report,fetchImpl:transport(b.catalog,{now,conflict:new Set([conflict])}),sleep:async()=>{}});
  const extra=stillUnsafe(r.blocked,exempt),extraIds=new Set(extra.map(x=>x.securityId));
  assert.equal(r.failure,null);assert.equal(r.admitted,b.catalog.securities.length-1-extra.length);
  assert.deepEqual(r.held.map(h=>[h.securityId,h.reason]),[[conflict,'OVERLAP_CLOSE_CONFLICT']]);
  assert.deepEqual(r.blocked.filter(x=>!extraIds.has(x.securityId)).map(x=>[x.securityId,x.reasonClass,x.reasonCode]),[[conflict,'PRICE_DISCONTINUITY_UNRESOLVED','OVERLAP_CLOSE_CONFLICT']]);
  const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8')),catalog=JSON.parse(await readFile(join(out,'catalog.json'),'utf8')),calendar=JSON.parse(await readFile(join(out,'calendar.json'),'utf8'));
  const sha=x=>createHash('sha256').update(x).digest('hex');
  assert.equal(sha(await readFile(join(out,'catalog.json'))),manifest.catalog.sha256);
  const N=b.catalog.securities.length,p=Isolation.verify(manifest,catalog,sha);assert.equal(p.admitted.length,N-1-extra.length);assert.deepEqual(p.blocked.map(x=>x.securityId).filter(id=>!extraIds.has(id)),[conflict]);
  assert.equal(catalog.securities.length,N,'the universe stays complete');assert.equal(Object.keys(manifest.series).length,N);assert.equal(manifest.securityCount,N);
  const projected=Sessions.refreshCatalog(catalog,calendar,{now});
  for(const s of projected.securities){const e=Admission.evaluate(s,s.listings[0],now);assert.equal(e.DISCOVER_ELIGIBLE,s.securityId!==conflict&&!extraIds.has(s.securityId),s.securityId);}
  const s=projected.securities.find(x=>x.securityId===conflict),e=Admission.evaluate(s,s.listings[0],now);assert.ok(e.discoverReasonCodes.includes('PUBLICATION_BLOCKED'));
  // A blocked security never gets a chart or a price, even though its old hash-bound series stays the refresh baseline.
  const client=Market.create({catalog:projected,rights:manifest.rights,audience:'public',now,usClient:{},loadSeries:async q=>{const binding=q.range==='1Y'?manifest.series[q.securityId]:manifest.history[q.securityId][q.range];return JSON.parse(await readFile(join(out,binding.url.replace('/discover/data/europe/','')),'utf8'));}});
  const ref={region:'EUROPE',securityId:conflict};for(const range of ['1Y','MAX'])assert.notEqual((await client.getPriceSeries(ref,{range})).state,'AVAILABLE');assert.notEqual((await client.getLatestPrice(ref)).state,'AVAILABLE');
  // Even a valid chart proof is refused once the publication blocks the listing.
  const lifted=structuredClone(projected.securities.find(x=>x.securityId!==conflict&&!extraIds.has(x.securityId)));assert.ok(Admission.evaluate(lifted,lifted.listings[0],now).DISCOVER_ELIGIBLE);lifted.listings[0].discoverPublication={status:'BLOCKED',reasonClass:'ADMISSION_CHECK_FAILED',reasonCode:'TEST'};assert.equal(Admission.evaluate(lifted,lifted.listings[0],now).DISCOVER_ELIGIBLE,false);
 }finally{await rm(out,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});await rm(report,{force:true});}
});

test('more than 5 % blocked securities (22 of 449, maxBlockedFor(universe)) abort the whole publication; nothing is written',async()=>{
 // Ein gehaltener Titel wird erst gesperrt, wenn das unveraenderte Frischetor ihn als veraltet sieht (mehr als 3 Sitzungen).
 // Auf dem Live-Stand vom 23.12.2026 lagen bis runDate wegen der Feiertage nur 3 Sitzungen (Lauf 51445783669), so dass die
 // Abbruchregel gar nicht erreicht wurde; deshalb der eingefrorene Stand (Dateikopf) und die Vorbedingung unten.
 const b=await base(),L=Isolation.maxBlockedFor(b.catalog.securities.length),now=runDate(b),out=await mkdtemp(join(tmpdir(),'eu-refresh-')),priv=await mkdtemp(join(tmpdir(),'eu-refresh-private-')),report=join(out,'..',out.split('/').pop()+'-report.json');
 // Nur Titel, die der Refresh bei Marketstack anfragt (Fiscal-Titel nicht): nur dort wirkt der Ueberlappungskonflikt.
 const exempt=unsafeDisplay(b),picked=b.catalog.securities.filter(s=>!exempt.has(s.securityId)&&!R.isFiscalCloseSource(s)).slice(0,L+1),many=new Set(picked.map(s=>s.securityId));
 // Vorbedingung: jeder gehaltene Titel ist zu now veraltet (mehr Sitzungen als die Frischegrenze 3), sonst liesse ihn das Tor zu.
 for(const s of picked){const l=s.listings[0],d=l.discoverChart.lastDate,lag=Calendar.sessions(l.mic,d,now.slice(0,10)).filter(x=>x.date>d&&Date.parse(x.close)<=Date.parse(now)).length;assert.ok(lag>3,s.securityId+' lag '+lag);}
 try{
  await assert.rejects(R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,privateDir:join(priv,'run'),now,apiKey:'test-key',reprobeKnownInvalid:true,reportPath:report,fetchImpl:transport(b.catalog,{now,conflict:many}),sleep:async()=>{}}),new RegExp('BLOCKED_SHARE_LIMIT_EXCEEDED:\\d+>'+L));
  const r=JSON.parse(await readFile(report,'utf8')),extra=stillUnsafe(r.blocked,exempt);assert.equal(r.blocked.length-extra.length,L+1);assert.deepEqual(r.blocked.filter(x=>!extra.includes(x)).map(x=>x.securityId).sort(),[...many].sort());
  await assert.rejects(readFile(join(out,'manifest.json')),'nothing is published');
 }finally{await rm(out,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});await rm(report,{force:true});}
});

test('append-only refresh keeps every old price, binds the new calendar and passes the unchanged gates',async()=>{
 const b=await base(),now=runDate(b),out=await mkdtemp(join(tmpdir(),'eu-refresh-')),priv=await mkdtemp(join(tmpdir(),'eu-refresh-private-'));
 const exempt=unsafeDisplay(b),rhm='ref_RHM_DE_XETR',skip=b.catalog.securities.find(s=>s.listings[0].mic==='XPAR'&&!exempt.has(s.securityId)).securityId,jump=b.catalog.securities.find(s=>s.listings[0].mic==='XMIL'&&!exempt.has(s.securityId)).securityId;
 const skipMic=b.catalog.securities.find(s=>s.securityId===skip).listings[0].mic,skipFrom=b.catalog.securities.find(s=>s.securityId===skip).listings[0].discoverChart.lastDate;
 const skipDay=Calendar.sessions(skipMic,skipFrom,now.slice(0,10))[2].date;
 let calls=0;const flaky=transport(b.catalog,{now,jump:new Set([jump]),skipDates:new Map([[skip,[skipDay]]])}),fetchImpl=async url=>{calls++;if(calls===3)return {status:500,headers:{get:()=>null},text:async()=>JSON.stringify({error:{code:500,type:'internal_error'}})};return flaky(url);};
 try{
  const r=await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,privateDir:join(priv,'run'),now,apiKey:'test-key',reprobeKnownInvalid:true,fetchImpl,sleep:async()=>{}});
  assert.equal(r.run.requests,b.catalog.securities.filter(x=>!R.isFiscalCloseSource(x)).length+1,'every Marketstack listing plus one bounded retry');assert.deepEqual(r.held,[]);
  const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8')),catalog=JSON.parse(await readFile(join(out,'catalog.json'),'utf8')),calendar=JSON.parse(await readFile(join(out,'calendar.json'),'utf8'));
  assert.deepEqual(catalog.securities.map(s=>s.securityId),b.catalog.securities.map(s=>s.securityId),'same European coverage');
  const raw=await readFile(join(out,'catalog.json'),'utf8');assert.ok(!raw.includes('test-key')&&!raw.includes('access_key'));
  const projected=Sessions.refreshCatalog(catalog,calendar,{now});
  const extra=stillUnsafe(manifest.publication.blocked,exempt),extraIds=new Set(extra.map(x=>x.securityId));
  assert.deepEqual(projected.securities.filter(s=>!Admission.evaluate(s,s.listings[0],now).DISCOVER_ELIGIBLE).map(s=>s.securityId).sort(),[...extraIds].sort());
  assert.equal(manifest.publication.admitted,b.catalog.securities.length-extra.length);assert.deepEqual(manifest.publication.blocked.filter(x=>!extraIds.has(x.securityId)),[]);
  const s=projected.securities.find(x=>x.securityId===rhm),p=s.listings[0].discoverChart,expected=Calendar.sessions('XETR',p.lastDate,now.slice(0,10)).filter(x=>Date.parse(x.close)<=Date.parse(now)).at(-1).date;
  assert.equal(p.lastDate,expected);assert.equal(p.sessionLag,0);assert.ok(p.calendarProof.coverageTo>now.slice(0,10));
  const one=JSON.parse(await readFile(join(out,'series',rhm+'.json'),'utf8')),long=JSON.parse(await readFile(join(out,'series-long',rhm+'.json'),'utf8'));
  const oldLong=b.long.get(rhm);assert.deepEqual(long.points.slice(0,oldLong.points.length),oldLong.points,'old prices unchanged');
  assert.equal(one.points.at(-1)[0],expected);assert.ok(one.points[0][0]>(+expected.slice(0,4)-1)+expected.slice(4));
  for(const range of ['1Y','MAX'])assert.ok(Admission.evaluate(s,s.listings[0],now,range).DISCOVER_ELIGIBLE,range);
  // A skipped provider day becomes a visible segment break, never an invented price.
  const sk=JSON.parse(await readFile(join(out,'series-long',skip+'.json'),'utf8'));
  assert.ok(!sk.points.some(x=>x[0]===skipDay));assert.ok(sk.segments.some(g=>g[0][0]>skipDay&&g[0][0]===sk.points.find(x=>x[0]>skipDay)[0]));
  // An unexplained jump on the newest day is not published; earlier verified days are.
  const j=projected.securities.find(x=>x.securityId===jump).listings[0].discoverChart,jl=JSON.parse(await readFile(join(out,'series-long',jump+'.json'),'utf8'));
  assert.equal(j.sessionLag,1);assert.equal(j.ranges.MAX.refresh.reason,'UNEXPLAINED_CLOSE_DISCONTINUITY');assert.ok(jl.points.at(-1)[0]<j.ranges.MAX.refresh.unpublishedFrom);
  // The public client accepts the refreshed hash-bound series for 1Y and MAX.
  const client=Market.create({catalog:projected,rights:manifest.rights,audience:'public',now,usClient:{},loadSeries:async q=>{const binding=q.range==='1Y'?manifest.series[q.securityId]:manifest.history[q.securityId][q.range];return JSON.parse(await readFile(join(out,binding.url.replace('/discover/data/europe/','')),'utf8'));}});
  const ref={region:'EUROPE',securityId:rhm,listingId:s.listings[0].listingId};
  for(const range of ['1Y','MAX']){const res=await client.getPriceSeries(ref,{range});assert.equal(res.state,'AVAILABLE',range+' '+res.reason);assert.equal(res.data.points.at(-1)[0],expected);}
  // Eröffnung/Hoch/Tief (europe-ohlc-1): neben dem Schluss, nur für Tage mit exakt gleichem Schluss; die Schlussreihe bleibt unberührt.
  // Der Ausgangsstand ist der veröffentlichte Stand: er darf schon Tageswerte tragen (seit dem ersten Lauf mit europe-ohlc-1).
  // Ältere Zeilen vor dem Überlappungstag bleiben unverändert erhalten; Überlappungstag und neue Tage kommen aus der Lieferung.
  const oldOne=b.series.get(rhm),overlap=oldLong.points.at(-1)[0],shortDays=new Set(one.points.map(p=>p[0]));
  const kept=(oldOne.ohlc?.rows||[]).filter(r=>r[0]<overlap&&shortDays.has(r[0]));
  assert.equal(one.ohlc.version,'europe-ohlc-1');assert.deepEqual(one.ohlc.columns,['date','open','high','low']);
  const days=one.points.filter(p=>p[0]>=overlap),byDay=new Map(one.ohlc.rows.map(r=>[r[0],r]));
  assert.deepEqual(one.ohlc.rows.map(r=>r[0]),[...kept.map(r=>r[0]),...days.map(p=>p[0])].slice(-260),'ältere Zeilen, Überlappungstag und neue Tage, sonst keine');
  for(const r of kept)if(byDay.has(r[0]))assert.deepEqual(byDay.get(r[0]),r,'ältere Tageswerte unverändert');
  for(const [d,c]of days){const r=byDay.get(d);assert.equal(r[1],+(c*0.995).toFixed(4));assert.equal(r[2],+(c*1.01).toFixed(4));assert.equal(r[3],+(c*0.98).toFixed(4));}
  assert.deepEqual(one.points.filter(p=>p[0]<oldLong.points.at(-1)[0]),oldOne.points.filter(p=>p[0]>=one.points[0][0]&&p[0]<oldLong.points.at(-1)[0]),'alte Schlusskurse byte-gleich');
  const y=await client.getPriceSeries(ref,{range:'1Y'});assert.deepEqual(y.data.ohlc.rows,one.ohlc.rows,'der Client reicht die Tageswerte durch');
  const m=await client.getPriceSeries(ref,{range:'MAX'});
  assert.equal(m.data.ohlc,null,'die lange Reihe trägt keine Tageswerte');
 }finally{await rm(out,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});

test('Lauf ohne neue Sitzung: die geprüfte Überlappung trägt nur Eröffnung/Hoch/Tief nach, die Schlussreihe bleibt byte-gleich',async(t)=>{
 const b=await base(),out=await mkdtemp(join(tmpdir(),'eu-refresh-')),priv=await mkdtemp(join(tmpdir(),'eu-refresh-private-'));
 // Eine Xetra-Aktie mit dem jüngsten Schluss (aus dem Katalog bestimmt, kein fester Wert).
 // Reihen aus dem Fiscal-Preisweg haelt der Lauf mit FISCAL_SOURCE_HOLD; ihr Schluss kann juenger sein als der Marketstack-Stand (Lauf 50874077643).
 const xetra=b.catalog.securities.filter(s=>s.listings[0].mic==='XETR'&&s.listings[0].discoverChart?.quoteBasis?.kind!=='FISCAL_CLOSE'),last=xetra.map(s=>s.listings[0].discoverChart.lastDate).sort().at(-1),rhm=xetra.find(s=>s.listings[0].discoverChart.lastDate===last).securityId;
 // Am Tag nach dem letzten Schluss, vor der nächsten Sitzung (Wochenende oder früher Morgen): keine neue abgeschlossene Sitzung.
 // Steht eine Reihe schon weiter als der juengste Xetra-Schluss (Fiscal-Preisweg nach Handelsschluss vor dem Abend-Refresh,
 // Laeufe 50874077643 und 50890270566; oder ein Abend-Refresh, in dem der Anbieter andere Plaetze schon, Xetra noch nicht
 // geliefert hat, Lauf 50906906246), gibt es keinen Zeitpunkt ohne neue Sitzung: der Fall ist erst nach dem naechsten Refresh baubar.
 const ahead=b.catalog.securities.filter(s=>s.listings[0].discoverChart.lastDate>last);
 if(ahead.length){await rm(out,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});t.skip(`${ahead.length} Reihen nach ${last}`);return;}
 const next=Calendar.sessions('XETR',last,new Date(Date.parse(last)+10*86400000).toISOString().slice(0,10)).find(x=>x.date>last);
 const now=new Date(Date.parse(next.date+'T06:00:00Z')).toISOString();
 try{
  const r=await R.refreshPublication({delistingNoticesPath:null,root,baselineDir:FX,out,privateDir:join(priv,'run'),now,apiKey:'test-key',reprobeKnownInvalid:true,fetchImpl:transport(b.catalog,{now}),sleep:async()=>{}});
  assert.ok(r.held.some(h=>h.securityId===rhm&&h.reason==='NO_NEW_COMPLETED_SESSION'),'RHM ohne neue Sitzung gehalten');
  const before=await readFile(join(FX,'series',rhm+'.json'),'utf8'),after=JSON.parse(await readFile(join(out,'series',rhm+'.json'),'utf8')),old=JSON.parse(before);
  assert.equal(JSON.stringify(after.points),JSON.stringify(old.points),'Schlusskurse byte-gleich');
  assert.equal(JSON.stringify(after.segments),JSON.stringify(old.segments));assert.deepEqual(after.provenance,old.provenance);
  // Der Ausgangsstand ist der veröffentlichte Stand: nach dem zweiten Lauf mit europe-ohlc-1 trägt er schon Tageswerte früherer Sitzungen
 // (Lauf 51010363857: Zeile vom 18.12. neben dem Überlappungstag 21.12.). Diese bleiben unverändert; nur der Überlappungstag kommt aus der Lieferung.
 const c=old.points.at(-1)[1],closes=new Set(old.points.map(p=>p[0])),kept=(old.ohlc?.rows||[]).filter(r=>r[0]<last&&closes.has(r[0]));
 assert.deepEqual(after.ohlc.rows,[...kept,[last,+(c*0.995).toFixed(4),+(c*1.01).toFixed(4),+(c*0.98).toFixed(4)]].slice(-R.OHLC_POLICY.maxSessions));
 }finally{await rm(out,{recursive:true,force:true});await rm(priv,{recursive:true,force:true});}
});
