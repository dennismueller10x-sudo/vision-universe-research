/* Real existing Discover pages. Candidate overlays are explicitly labelled;
   live acceptance has no interception. Bounded representative browser sample. */
import {consumerUrl,consumerRows,routeConsumerCode,CONSUMER_CODE,CONSUMER_MAIN} from './consumer-page.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {accessStateFor,STORAGE_KEY} from '../access-gate/build.mjs';
import {eligibilityRollout} from './eligibility-rollout.mjs';
import {eligibilityValid} from './universe-approval.mjs';
import {objectPool} from './bounded-objects.mjs';
import {runCaseWithOneRetry,isRetriable,assertHostingStatuses} from './qa-retry.mjs';
import {accessGateDiagnostics} from './browser-diagnostics.mjs';
import {readLiveAsset,isTransientNetworkError,networkError,LIVE_SETTLE_MS,LIVE_READ_CONCURRENCY} from './live-asset-read.mjs';
import {waitForHydratedConsumer} from './hydrated-consumer-review.mjs';
import {qaDeadline,isBudgetError,assertCaseBudget,waitBudget,isHostingRetry,budgetTiming} from './qa-budget.mjs';
const qaStartedAt=Date.now(); // Laufzeit gegen die Frist (Fruehwarnung ab 85 %, refresh-live-verify)
// Wartezeit je Seite: Runner mit hoher Last brauchten ueber 30 s (Laeufe 43256989488, 43298776094: TimeoutError, Kandidaten-QA rot).
const QA_WAIT_MS=90000;
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1],live=args.includes('--live'),directory=arg('--consumer'),out=arg('--out');
const origin='https://research.visionuniverse.de';mkdirSync(dirname(out),{recursive:true});
const sample=JSON.parse(readFileSync(arg('--sample')));
// Transienter Netzfehler beim Lesen der Live-Auslieferung: Bericht mit typisiertem Fehler statt Absturz ohne Bericht (die Live-Verifikation darf nur diesen Fall wiederholen).
/* Zeitbudget (qa-budget.mjs, nur live): Frist von refresh-live-verify. Vor dem harten Abbruch endet die QA selbst mit Bericht
   (error.name QaBudgetExhausted) und belegten Hosting-Wiederholungen; ob wiederholt wird, entscheidet refresh-live-verify (decide). */
const deadline=live?qaDeadline():null,hosting={assetHostingRetries:0,caseHostingRetries:0,caseTimeoutRetries:0};
const transientExit=e=>{if(!live||!(isTransientNetworkError(e)||isBudgetError(e)))throw e;const t=isBudgetError(e)?e:networkError('live read',e);writeFileSync(out,JSON.stringify({status:'FAIL',mode:'ACTUAL_PRODUCTION',error:{name:t.name,code:t.code},hosting},null,2)+'\n');console.error(t.message);process.exit(1);};
const proof=live?await(async()=>(await fetch(origin+'/company-intelligence-refresh.json?qa='+Date.now())).json())().catch(transientExit):null;
const m=live?proof.manifest:JSON.parse(readFileSync(join(directory,'manifest.json')));assert(eligibilityValid(m));assert.equal(m.generation,sample.generation);
const payloads=new Map();
if(live)await new Promise(r=>setTimeout(r,Number(process.env.VU_LIVE_SETTLE_MS??LIVE_SETTLE_MS))); // Hosting nach dem Deploy setzen lassen
await objectPool(Object.entries(m.assets),async ([path,meta])=>{
 const b=live?await readLiveAsset(origin+'/company-intelligence/data/'+path,meta,{deadline,onRetry:r=>{if(isHostingRetry(r))hosting.assetHostingRetries++;console.log(JSON.stringify({hostingRetry:path,...r}));}}):readFileSync(join(directory,path));
 assert.equal(b.length,meta.bytes,path);assert.equal(createHash('sha256').update(b).digest('hex'),meta.sha256,path);payloads.set(path,b);
},live?LIVE_READ_CONCURRENCY:12).catch(transientExit);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),cases=[];
const state=accessStateFor(process.env.RESEARCH_ACCESS_PASSWORD);
/* Kandidaten-Code der Verbraucherseite (Aktienanalyse, consumer-page.mjs) aus dem Checkout. */
const code=Object.fromEntries(CONSUMER_CODE.map(p=>[p,readFileSync(p,'utf8')]));
const rollout=live?null:eligibilityRollout(readFileSync('company-intelligence/config/rollout.js','utf8'),m,{canary:true});
const release=await(async()=>(await fetch(origin+'/release-delivery.json?qa='+Date.now())).json())().catch(transientExit);
const tickers=sample.stocks,matrices=[...new Set([...sample.groups.HIGH_PROFILE,...sample.groups.SPARSE.slice(0,3),...sample.groups.INTERNATIONAL_ADR.slice(0,2),...(sample.groups.MASTER_DETAIL||[]).slice(0,2)])];
const work=[...tickers.map(ticker=>({ticker,width:390,theme:'dark'})),...matrices.flatMap(ticker=>[390,430,768,1440].flatMap(width=>['dark','light'].filter(theme=>width!==390||theme!=='dark').map(theme=>({ticker,width,theme}))))];
let failure=null;const retriedAfterTimeout=[];
/* Befund bei einem Timeout: war die Zugangsschranke sichtbar (der Zugangsstatus der QA wurde nicht angenommen), wurde der gesetzte Status gelesen,
   und hat sich die LIVE ausgelieferte Version (Seitenrahmen kommt live) waehrend der QA geaendert? Nur lesend, nie ein Passwort oder Statuswert im Bericht. */
async function diagnose(page){
 const dom=await accessGateDiagnostics(page,{storageKey:STORAGE_KEY});
 const liveCommit=await fetch(origin+'/release-delivery.json?qa='+Date.now()).then(r=>r.json()).then(d=>d.sourceCommit||null).catch(()=>null);
 return {url:page.url(),dom,startCommit:release?.sourceCommit||null,liveCommitNow:liveCommit,liveReleaseChangedDuringQa:Boolean(liveCommit&&release?.sourceCommit&&liveCommit!==release.sourceCommit)};
}
async function routes(page){
 if(live)return;
 await page.route('**/company-intelligence/data/**',route=>{const path=new URL(route.request().url()).pathname.split('/company-intelligence/data/')[1];return route.fulfill({status:payloads.has(path)?200:404,contentType:'application/json',body:payloads.get(path)||'{}'});});
 await routeConsumerCode(page,{...code,'company-intelligence/config/rollout.js':rollout});
}
try{
 const locked=await browser.newPage({serviceWorkers:'block'});let protectedRequests=0;locked.on('request',r=>{if(r.url().includes('/company-intelligence/data/'))protectedRequests++;});
 await locked.goto(consumerUrl(origin,'AAPL'));await locked.waitForSelector('#research-access-gate');assert.equal(protectedRequests,0);await locked.close();
 // 23.11.2026 (Refresh 45261750453): erster Fall TSLA/390/dark lief 90 s in den Timeout, die Seite zeigte die Zugangsschranke und es kam kein
 // Datenrequest. Darum: (1) Diagnose im Fehlerbericht (Schranke sichtbar, Live-Commit vor/nach dem Fehler), (2) genau EINE Wiederholung mit frischer
 // Seite, nur nach einem TimeoutError des Warte-Schritts; jede inhaltliche Pruefung (assert) bleibt unveraendert streng und wird nie wiederholt.
 const runCase=async ({ticker,width,theme},attempt)=>{
  assertCaseBudget(deadline,attempt>1?'CASE_RETRY':'CASES'); // zu wenig Zeit: Bericht statt Abbruch
  const cid=Object.keys(m.eligibility).find(c=>m.eligibility[c].tickers.includes(ticker));assert(cid,ticker);
  const expected=JSON.parse(payloads.get(`snapshots/${m.generation}/${cid}.json`)),flags=m.eligibility[cid].modules;
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:860},colorScheme:theme}),errors=[],requests=[],scriptFailures=[],stockResponses=[];
  try{
   await routes(page);await page.addInitScript(({key,state,theme})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('vu-discover-theme-v1',theme);},{key:STORAGE_KEY,state,theme});
   page.on('pageerror',e=>errors.push(String(e.stack||e.message).slice(0,500)));page.on('response',r=>{if(r.url().includes('/company-intelligence/data/'))requests.push({path:new URL(r.url()).pathname,status:r.status()});if(r.url().includes('/discover/data/stocks/'))stockResponses.push({path:new URL(r.url()).pathname,status:r.status()});if(r.request().resourceType()==='script'&&r.status()>=400)scriptFailures.push({path:new URL(r.url()).pathname,status:r.status()});});page.on('requestfailed',r=>{if(r.resourceType()==='script')scriptFailures.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText});if(r.url().includes('/discover/data/stocks/'))stockResponses.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText});});
   const navigationStarted=Date.now();
   await page.goto(consumerUrl(origin,ticker),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(({cid,generatedAt,main})=>{const e=document.querySelector('.ci-company-intelligence');return document.querySelector(main)?.getAttribute('aria-busy')==='false'&&e?.dataset.state==='AVAILABLE'&&e.dataset.companyId===cid&&e.dataset.generatedAt===generatedAt&&e.getAttribute('aria-busy')==='false';},{cid,generatedAt:expected.generatedAt,main:CONSUMER_MAIN},{timeout:waitBudget(deadline,QA_WAIT_MS)});
   // Price/screener hydration can replace the chapter after its first ready
   // marker. Inspect the settled real page, preserving every content assertion.
   await waitForHydratedConsumer(page,{companyId:cid,generatedAt:expected.generatedAt,timeout:waitBudget(deadline,QA_WAIT_MS)});
   const consumerReadyMilliseconds=Date.now()-navigationStarted;
   const chapter=page.locator('.ci-company-intelligence'),text=await chapter.innerText();
   /* Erwartung aus demselben Modul wie die Seite (aktie/unternehmen.js) mit den Freigaben der Lieferung. Das Profil steht im
      Lexikon-Teil der Aktienanalyse (ausserhalb des Kapitels); Geschaeftszahlen kommen dort aus den SEC-Daten der Seite. */
   const rows=await consumerRows(page,expected,flags);
   assert.equal(await page.locator('.ci-profile[lang=de]').count()>0,Boolean(rows.profile),ticker+':profile');
   if(rows.profile){
    const rendered=(await page.locator('.ci-profile').allTextContents()).join(' ').replace(/\s+/g,' ').trim();
    assert.equal(rendered,expected.companyProfile.description.replace(/\s+/g,' ').trim(),ticker+':exact-reviewed-profile');
   }
   assert.equal(await chapter.locator('.ci-change').count()>0,rows.changes.length>0,ticker+':changes');
   assert.equal(await chapter.locator('.ci-story[data-intelligence-type]:visible').count()>0,rows.news.length>0,ticker+':aktuelles');
   assert.equal(await chapter.locator('.ci-event').count()>0,Boolean(rows.next),ticker+':events');
   assert.equal(await chapter.locator('.ci-missing-profile').count(),0);assert.equal(await page.locator('vu-navigation').count(),1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,ticker+':overflow');assert.deepEqual(errors,[],ticker);
   assert(requests.some(r=>r.path.includes(m.generation)));assertHostingStatuses(requests);
   // Expectation comes from the shipped view model (hidden past/superseded estimates are not defects);
   // the rendered event pills must match it in both directions.
   const estimatedPills=await chapter.locator('.ci-event .ci-pill',{hasText:'Geschätzt'}).count();
   if(rows.next&&rows.next.estimated)assert(estimatedPills>0,ticker+':valid-estimated-window-not-rendered');
   else assert.equal(estimatedPills,0,ticker+':estimated-window');
   if(estimatedPills>0)assert(text.includes('Geschätzt'));
   assert(!text.includes('keine Meldungen enthalten'));assert(!text.includes('Kein bestätigter kommender Termin'));
   const links=await chapter.locator('a').evaluateAll(as=>as.map(a=>({url:a.href,height:a.getBoundingClientRect().height})));assert(links.filter(l=>l.height>0).every(l=>l.height>=44&&l.url.startsWith('https:')));
   if(width===390&&theme==='dark'||matrices.includes(ticker)&&[430,1440].includes(width)&&theme==='dark')await chapter.screenshot({path:out+'-'+ticker+'-'+width+'-'+theme+'.png'});
   // Element captures can reposition fixed navigation within a tall image.
   // Also retain the actual viewport, including the existing header and nav,
   // for the high-profile mobile/desktop light and dark manual review.
   if(sample.groups.HIGH_PROFILE.includes(ticker)&&[390,430,1440].includes(width)){
    await chapter.evaluate(e=>window.scrollTo({top:window.scrollY+e.getBoundingClientRect().top-88,behavior:'instant'}));
    await page.screenshot({path:out+'-viewport-'+ticker+'-'+width+'-'+theme+'.png'});
   }
   cases.push({ticker,cid,width,theme,status:'PASS',attempt,modules:flags,consumerNews:expected.news.length,
    visibleIntelligenceItems:await chapter.locator('.ci-story[data-intelligence-type]:visible').count(),profileTextHash:expected.companyProfile?.profileTextHash||null,
    consumerReadyMilliseconds,issuerPayloadBytes:m.assets[`snapshots/${m.generation}/${cid}.json`].bytes,
    profileObjectBytes:expected.companyProfile?Buffer.byteLength(JSON.stringify(expected.companyProfile)):0,
    uniqueConsumerRequestedBytes:[...new Set(requests.map(r=>r.path.split('/company-intelligence/data/')[1]))].reduce((sum,path)=>sum+(m.assets[path]?.bytes||0),0)});
  }catch(e){failure={ticker,cid,width,theme,attempt,message:String(e.message).slice(0,600),errors,requests,scriptFailures,stockResponses,visibleText:(await page.locator(CONSUMER_MAIN).innerText().catch(()=>'' )).slice(0,500),diagnosis:await diagnose(page)};await page.screenshot({path:out+(attempt>1?'-failure.png':'-failure-attempt1.png')}).catch(()=>{});throw e;}finally{await page.close();await new Promise(r=>setTimeout(r,750));}
 };
 await objectPool(work,c=>runCaseWithOneRetry(runCase,c,{retriable:isRetriable,onRetry:e=>{
  if(e?.name==='TransientHostingError')hosting.caseHostingRetries++;else hosting.caseTimeoutRetries++;
  retriedAfterTimeout.push({ticker:c.ticker,width:c.width,theme:c.theme,message:String(e.message).slice(0,200),diagnosis:failure?.diagnosis||null});
  console.log(JSON.stringify({retriedAfterTimeout:{ticker:c.ticker,width:c.width,theme:c.theme,gateShown:failure?.diagnosis?.dom?.gateShown??null,liveReleaseChangedDuringQa:failure?.diagnosis?.liveReleaseChangedDuringQa??null}}));
  failure=null;
 }}),1);
 for(const ticker of sample.ineligible){
  assertCaseBudget(deadline,'INELIGIBLE');
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:860}});await routes(page);await page.addInitScript(({key,state})=>localStorage.setItem(key,JSON.stringify(state)),{key:STORAGE_KEY,state});let requests=0;const errors=[];
  page.on('request',r=>{if(r.url().includes('/company-intelligence/data/'))requests++;});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(consumerUrl(origin,ticker));await page.waitForFunction(main=>document.querySelector(main)?.getAttribute('aria-busy')==='false',CONSUMER_MAIN,{timeout:waitBudget(deadline,QA_WAIT_MS)});
  assert.equal(requests,0,ticker+':ineligible-request');assert.equal(await page.locator('.ci-company-intelligence').count(),0,ticker);assert.equal(await page.locator('vu-navigation').count(),1);assert.deepEqual(errors,[]);
  cases.push({ticker,status:'PASS',eligible:false,consumerRequests:0});await page.close();
 }
 writeFileSync(out,JSON.stringify({status:'PASS',mode:live?'ACTUAL_PRODUCTION':'REAL_CONSUMER_ROUTED_CANDIDATE',generation:m.generation,sourceCommit:release.sourceCommit,seed:sample.seed,verifiedAssets:payloads.size,protectedAccess:true,retriedAfterTimeout,hosting,timing:budgetTiming({startedAt:qaStartedAt,deadline,endedAt:Date.now(),completedCases:cases.length,totalCases:work.length+sample.ineligible.length}),cases},null,2)+'\n');
}catch(e){writeFileSync(out,JSON.stringify({status:'FAIL',mode:live?'ACTUAL_PRODUCTION':'REAL_CONSUMER_ROUTED_CANDIDATE',generation:m.generation,...(isBudgetError(e)?{error:{name:e.name,code:e.code}}:{}),failure,retriedAfterTimeout,hosting,timing:budgetTiming({startedAt:qaStartedAt,deadline,endedAt:Date.now(),completedCases:cases.length,totalCases:work.length+sample.ineligible.length}),completedCases:cases.length,totalCases:work.length+sample.ineligible.length},null,2)+'\n');throw e;}finally{await browser.close();}
