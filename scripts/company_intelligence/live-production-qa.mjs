/* Actual production origin, no query opt-in; secrets remain runner-only. */
import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {accessStateFor,STORAGE_KEY} from '../access-gate/build.mjs';
import {runtimeCandidate} from './runtime-candidate.mjs';
import {assertConsumerResponses} from './browser-delivery-proof.mjs';
import {verifyPropagation,evaluateRelease,PropagationError,CAUSE,DEFAULTS,referenceDataSha256} from './propagation-proof.mjs';
import {attachDiagnostics,collectFailure,bounded,redactor} from './browser-diagnostics.mjs';
import {openCompanyIntelligence} from './hydrated-consumer-review.mjs';
import {consumerUrl} from './consumer-page.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const {fetchWithRetry}=require('../../company-intelligence/api/contract.js');
const args=process.argv.slice(2),arg=(k,f)=>args.includes(k)?args[args.indexOf(k)+1]:f;
const routine=args.includes('--routine');
/* Kapitel sichtbar machen: Oeffnen der umschliessenden Profi-Ansicht und Sichtbarkeit der Ueberschrift sind ein
   begrenzt wiederholbarer Schritt (3 Versuche je 15 s), nie ein Pruefpunkt. Eine Neudarstellung der Discover-Seite nach dem
   Oeffnen schliesst das <details> wieder (21.11.2026, Pages-Lauf 44861854189: h2 62x "hidden", dann Rollback). Danach wie bisher. */
async function showChapter(page,attempts=3){
 for(let n=1;;n++){
  await openCompanyIntelligence(page);
  try{await page.waitForSelector('.ci-company-intelligence h2',{state:'visible',timeout:15000});return;}
  catch(e){if(n>=attempts||e?.name!=='TimeoutError')throw e;}
 }
}
/* Kapitel fertig dargestellt: Navigation genau einmal, Kapitel nicht mehr im Laden (aria-busy=false) und mit Links. Begrenzt
   wiederholbar (3 Versuche je 15 s; vor jedem weiteren Versuch das Kapitel erneut sichtbar machen), nie ein Pruefpunkt: die
   Pruefungen danach bleiben unveraendert: nach dem letzten Versuch faellt der Schritt ohne eigenen Fehler auf sie durch, ein
   dauerhaft falscher Zustand scheitert also weiter mit demselben AssertionError (gleiche Klassifizierung REAL). Anlass: 09.12.2026, Pages-Lauf
   48302748119 (achte Abschaltung). Discover hing das Kapitel nach showChapter neu ein (index.json zweimal geladen); das neue
   Kapitel lud noch und lag im wieder geschlossenen <details>, als das 5-s-Fenster von eventually ablief -> 0 Links, REAL,
   Rollback, Gate zu. Dieselbe Generation 4d0b98e1 hatte die Live-QA um 10:40 UTC bestanden. */
async function chapterSettled(page,attempts=3){
 for(let n=1;;n++){
  try{await page.waitForFunction(()=>document.querySelectorAll('vu-navigation').length===1&&[...document.querySelectorAll('.ci-company-intelligence')].some(c=>c.getAttribute('aria-busy')==='false'&&c.querySelector('a')),null,{timeout:15000});return;}
  catch(e){if(e?.name!=='TimeoutError')throw e;if(n>=attempts)return;}
  try{await showChapter(page);}catch(e){if(e?.name!=='TimeoutError')throw e;return;}
 }
}
/* Darstellungs-Timing ist kein Pruefpunkt (Audit 21.11.2026, fuenfte Abschaltung). Begrenzt wiederholbar, nie unbegrenzt:
   - eventually: wartet hoechstens ~5 s (10 x 500 ms) darauf, dass eine Zustandsabfrage wahr wird, und gibt den letzten Wert zurueck.
     Die anschliessende Pruefung bleibt unveraendert; ein dauerhaft falscher Zustand scheitert also weiter sofort mit demselben Fehler.
   - gotoWithRetry: Navigation (Timeout/Netz) hoechstens 3 mal, jeder andere Fehler sofort.
   - shoot: Screenshot ist Kosmetik; 3 Versuche, scheitert er weiter, wird ohne Bild weiter geprueft (Bericht: screenshot=false). */
async function eventually(read,{tries=10,delayMs=500}={}){
 let v=await read();
 for(let i=1;i<tries&&!v;i++){await new Promise(r=>setTimeout(r,delayMs));v=await read();}
 return v;
}
async function gotoWithRetry(page,url,options,attempts=3){
 for(let n=1;;n++){
  try{return await page.goto(url,options);}
  catch(e){if(n>=attempts||e?.name!=='TimeoutError')throw e;}
 }
}
async function shoot(page,path){
 for(let i=0;i<3;i++){try{await page.screenshot({path,timeout:10000});return true;}catch{await new Promise(r=>setTimeout(r,500));}}
 return false;
}

const origin=arg('--url','https://research.visionuniverse.de').replace(/\/$/,''),out=arg('--out','/tmp/company-intelligence-live');
assert(origin==='https://research.visionuniverse.de','EXISTING_PRODUCTION_ORIGIN_REQUIRED');mkdirSync(out,{recursive:true});
const expectedSha=process.env.EXPECTED_PRODUCTION_SHA||null;
/* Referenz-Hash der Discover-Datei: nur mit erwartetem Commit, denn nur dann entspricht der Checkout dem gebauten Release. */
const dataRef=referenceDataSha256(fileURLToPath(new URL('../../discover/data/stocks/US_REAL/AAPL.json',import.meta.url)),expectedSha),localDataSha=()=>dataRef.sha256;
/* Zeitbudget des Jobs (timeout-minutes 35, davon Checkout/Installation/andere QA-Schritte schon verbraucht): Reserve konfigurierbar. */
const startedAt=Date.now(),budget={startedAt,totalMs:Number(process.env.CI_QA_BUDGET_MS)||20*60000,reserveMs:Number(process.env.CI_QA_RESERVE_MS)||3*60000,proofMaxMs:DEFAULTS.maxMs};
const secrets=(()=>{try{const pw=process.env.RESEARCH_ACCESS_PASSWORD;return [pw,...Object.values(accessStateFor(pw)||{})].filter(v=>typeof v==='string'&&v.length>=8);}catch{return [];}})();
const redact=redactor(secrets);
const writeReport=report=>writeFileSync(out+'/report.json',redact(JSON.stringify(report,null,2))+'\n');
const brief=p=>p&&{referenceData:dataRef.reason??'SHA256',status:p.status,cause:p.cause,message:p.message,elapsedMs:p.elapsedMs,maxMs:p.maxMs,attemptCount:p.attemptCount,intermediateSeen:p.intermediateSeen,fingerprint:p.fingerprint,observed:p.observed,expectedSha:p.expectedSha,attempts:p.attempts};
let failure=null;
/* Eine Browser-Bewertung des bereits als ausgeliefert BEWIESENEN Releases. Fehler hier sind echte Fehler. */
/* Das Scrollen vor dem Screenshot ist Kosmetik, keine Pruefung. Rendert die Seite den Abschnitt gerade neu (Lauf 44312137021,
   18.11.2026: "Element is not attached to the DOM / not stable"), wird mit frisch aufgeloestem Element hoechstens 3 mal wiederholt;
   scheitert es weiter, wird ohne Scrollen fotografiert. Alle Pruefungen (Text, Links, Antworten, Seitenfehler) laufen davor. */
async function scrollForScreenshot(chapter){
 for(let i=0;i<3;i++){try{await chapter.scrollIntoViewIfNeeded({timeout:5000});return true;}catch{await new Promise(r=>setTimeout(r,500));}}
 return false;
}
async function phase({propagation,attempt,previousFailure}){
const deliveryRetries=[];
const get=path=>fetchWithRetry(fetch,origin+path+'?ci-proof='+Date.now(),{signal:AbortSignal.timeout(30000),cache:'no-store'},retry=>deliveryRetries.push({path,...retry}));
const fetchJSON=async path=>{const r=await get(path);assert(r.ok,path+' '+r.status);return r.json();};
let release=null,delivery=null,browser=null,assetEntries=[],activePage=null,active=null;const cases=[];
try{
 /* Erwartetes Manifest erst NACH dem Propagationsbeweis laden: ein Abruf davor brach bei gemischtem Stand ungeschuetzt ab
    (kein Bericht, keine Ursache). Fehler hier sind echte Fehler nach bewiesener Propagation (Bericht + Rollback-Pfad). */
 const {manifest:reviewed}=await runtimeCandidate();
 release=await fetchJSON('/release-delivery.json');
 if(expectedSha)assert.equal(release.sourceCommit,expectedSha,'WRONG_PRODUCTION_COMMIT');
 delivery=await fetchJSON('/company-intelligence-delivery.json');assert.equal(delivery.generation,reviewed.generation);assert.equal(delivery.issuers,reviewed.scope==='PER_ISSUER_ELIGIBILITY'?Object.keys(reviewed.eligibility).length:45);assert.equal(delivery.cohortStocks,reviewed.tickers.length);
 assetEntries=Object.entries(reviewed.assets).filter(([path])=>!routine||path==='index.json'||path.endsWith('/lookup/AA.json')||path.endsWith('/lookup/XP.json')||path.endsWith('/iss_cik_0000320193.json')||path.endsWith('/iss_cik_0001810997.json'));
 for(const [path,meta] of assetEntries){
  const r=await get('/company-intelligence/data/'+path);assert(r.ok,path+' '+r.status);const bytes=Buffer.from(await r.arrayBuffer());assert.equal(bytes.length,meta.bytes,path);assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256,path);
 }
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const closed=await browser.newPage();await gotoWithRetry(closed,consumerUrl(origin,'AAPL'));await closed.waitForSelector('#research-access-gate',{timeout:45000});assert.equal(await closed.locator('.ci-company-intelligence').count(),0);await closed.close();
 const state=accessStateFor(process.env.RESEARCH_ACCESS_PASSWORD);
 for(const ticker of (routine?['AAPL','XPEV']:['AAPL','NVDA','TSLA','MSFT','PLTR','GOOG','GOOGL','XPEV','BOH','SBSI','AMPY'])){
  const page=await browser.newPage({viewport:{width:390,height:860}}),errors=[],responses=[],diagnostics=attachDiagnostics(page,{origin});
  activePage=page;active={ticker,errors,responses,diagnostics};
  await page.addInitScript(({key,state})=>localStorage.setItem(key,JSON.stringify(state)),{key:STORAGE_KEY,state});
  page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/company-intelligence/data/'))responses.push({url:r.url(),status:r.status()});});
  await gotoWithRetry(page,consumerUrl(origin,ticker),{waitUntil:'domcontentloaded'});await showChapter(page);
  /* Aktienanalyse zeigt das Kapitel schon im Laden (aria-busy=true); gezaehlt und geprueft wird erst der fertige Stand
     (14.12.2026: TSLA zaehlte 2 von 3 Datenpfaden, der dritte war noch unterwegs). Die Pruefungen selbst bleiben. */
  await chapterSettled(page);
  const chapter=page.locator('.ci-company-intelligence');assert(!(await chapter.innerText()).includes('derzeit nicht verfügbar'),ticker);assert.deepEqual(errors,[]);await eventually(async()=>!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assertConsumerResponses(responses,ticker);
  await chapterSettled(page);assert.equal(await page.locator('vu-navigation').count(),1);assert(await chapter.locator('a').count()>0);await scrollForScreenshot(chapter);const screenshot=await shoot(page,out+'/'+ticker+'-390.png');
  cases.push({ticker,width:390,status:'PASS',screenshot,consumerRequests:responses});await page.close();
 }
 writeReport({status:'PASS',origin,sourceCommit:release.sourceCommit,generation:delivery.generation,verifiedAssetHashes:assetEntries.length,deliveryRetries,routine,protectedExistingAccessGate:true,noQueryOptIn:true,attempt,previousFailure,propagation:brief(propagation),cases});
 console.log(JSON.stringify({status:'PASS',sourceCommit:release.sourceCommit,generation:delivery.generation,assets:assetEntries.length,stocks:cases.length,routine,attempt,propagationAttempts:propagation.attemptCount}));
 return {stocks:cases.length};
}catch(error){
 const found=activePage?await collectFailure(activePage,active.diagnostics,{screenshotPath:out+'/failure.png'}):{page:null,diagnostics:null,screenshot:null};
 const markers=activePage?await bounded(activePage.locator('.ci-company-intelligence').evaluateAll(es=>es.map(e=>({state:e.dataset.state,companyId:e.dataset.companyId,generatedAt:e.dataset.generatedAt,text:e.innerText.slice(0,1200)}))).catch(()=>[]),[]):[];
 error.observed={metaRelease:found.page?.metaRelease??null};
 failure={status:'FAIL',cause:'BROWSER_ASSERTION_AFTER_PROVEN_PROPAGATION',sourceCommit:release?.sourceCommit??propagation.observed.commit,generation:delivery?.generation??null,attempt,previousFailure,propagation:brief(propagation),active:active&&{ticker:active.ticker,errors:active.errors,responses:active.responses},markers,accessGate:found.page?.accessGate??null,pageText:found.page?.text??null,pageState:found.page,browserDiagnostics:found.diagnostics,screenshot:found.screenshot,deliveryRetries,error:{name:error.name,message:String(error.message).slice(0,2000)},completedCases:cases.length};
 writeReport(failure);
 throw error;
}finally{if(browser)await browser.close();}
}
try{
 const done=await evaluateRelease({
  budget,
  prove:o=>verifyPropagation({origin,expectedSha,ci:'ON',expectedDataSha256:localDataSha(),log:a=>console.error('propagation',JSON.stringify({n:a.n,atMs:a.atMs,ok:a.ok,observed:a.observed,failed:(a.failed||[]).map(c=>c.name+':'+c.cause)})),...o}),
  runBrowser:phase
 });
 if(done.retried)console.log('::warning title=Live-QA erst im zweiten Versuch bestanden::'+redact(String(done.previousFailure?.message||'').replace(/[\r\n%]+/g,' ').slice(0,300))+' | Grund: '+(done.previousFailure?.decision?.reason||'?')+' | Kennung: '+(done.propagation?.fingerprint||'?'));
}catch(error){
 if(error instanceof PropagationError)writeReport({status:'FAIL',cause:CAUSE,origin,sourceCommit:expectedSha,propagation:brief(error.propagation),previousFailure:error.previousFailure??null,error:{name:error.name,message:String(error.message).slice(0,2000)}});
 else if(failure&&error.propagationEvidence){const e=error.propagationEvidence;writeReport({...failure,previousFailure:error.previousFailure??failure.previousFailure,propagation:brief(e.proof),reproof:brief(e.reproof),retryDecision:e.decision});}
 throw error;
}
