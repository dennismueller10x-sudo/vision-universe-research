/* Lebenszyklus der Unternehmensdaten in der Aktienanalyse (/aktie/#/<T>/analyse, seit 13.12.2026 die einzige Anzeige).
   Komponententest mit synthetischen Daten und der echten Seite aus dem Checkout, nie Ledger- oder Abdeckungsdaten:
   ein Aktienwechsel bricht vorbereitete Daten nicht ab, eine spaete Antwort der vorigen Aktie aendert die neue Seite nicht,
   und eine haengende Anfrage endet nach 10 s als „nicht verfuegbar“. Die Aktien TESTA/B/C stehen in keinem Discover-Datensatz,
   die Seite zeigt sie wie Aktien nur aus dem Stamm (aktie/app.js#masterView). */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join, normalize, extname} from 'node:path';
import {createRequire} from 'node:module';
import {consumerUrl, CONSUMER_MAIN} from './consumer-page.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const {SCHEMA}=require('../../company-intelligence/api/contract.js');
const ROOT=process.cwd();
const generation='f'.repeat(24),generatedAt=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
const symbols=['TESTA','TESTB','TESTC'],flags={profile:false,aktuelles:false,financials:true,whatChanged:false,nextEvent:false,calls:false,documents:false};
const cids=Object.fromEntries(symbols.map((t,i)=>[t,'iss_cik_'+String(i+1).padStart(10,'0')]));
const index={schema:SCHEMA,state:'AVAILABLE',generation,companies:{},tickers:{}};
for(const t of symbols){index.companies[cids[t]]=`snapshots/${generation}/${cids[t]}.json`;index.tickers[t]=[{companyId:cids[t],instrumentId:'vu_'+String(symbols.indexOf(t)+1).padStart(14,'0')}]}
const payload=t=>({schema:SCHEMA,state:'AVAILABLE',companyId:cids[t],generatedAt,listings:[{symbol:t,instrumentId:index.tickers[t][0].instrumentId}],news:[],events:[],earnings:[],filings:[],calls:[],timeline:[],materials:[],earningsBundles:[],eligibility:{modules:flags},latestFinancials:{state:'AVAILABLE',currency:'USD',reportingPeriod:'2026-06-30',fiscalYear:2026,fiscalQuarter:'Q2',sourceAsOf:generatedAt,metrics:{revenue:{current:{value:t==='TESTB'?200:100,unit:'USD'}}}}});
const rollout=`(function(g){const config={stage:1,expectedGeneration:'${generation}',base:'/company-intelligence/data/',eligibility:${JSON.stringify(Object.fromEntries(symbols.map(t=>[t,{status:'ELIGIBLE_FULL',companyId:cids[t],modules:flags}])))},enabled:t=>!!config.eligibility[String(t).toUpperCase()]};g.VUCompanyIntelligenceRollout=config;})(globalThis);`;
const TYPES={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
let heldA,receivedA,abortedA=false;const waitingA=new Promise(r=>receivedA=r);
const server=createServer(async(req,res)=>{
 const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const send=value=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(value))};
 if(path==='/company-intelligence/config/rollout.js'){res.setHeader('content-type','application/javascript');res.end(rollout);return}
 if(path==='/company-intelligence/data/index.json'){send(index);return}
 if(path.startsWith('/company-intelligence/data/')){
  const t=symbols.find(t=>path.endsWith(cids[t]+'.json'));
  if(t==='TESTA'){heldA=()=>send(payload(t));res.on('close',()=>{if(!res.writableEnded)abortedA=true});receivedA();return}
  if(t==='TESTC')return; // haengt absichtlich: beweist die Frist von 10 s
  if(t){send(payload(t));return}res.writeHead(404);res.end();return;
 }
 const file=normalize(join(ROOT,path.endsWith('/')?path+'index.html':path));
 if(!file.startsWith(ROOT)){res.writeHead(403);res.end();return}
 try{const body=await readFile(file);res.setHeader('content-type',TYPES[extname(file)]||'application/octet-stream');res.end(body);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,args:['--no-sandbox']}),page=await browser.newPage(),failures=[],errors=[];
page.on('requestfailed',r=>{if(r.url().includes('/company-intelligence/data/'))failures.push({url:r.url(),error:r.failure()?.errorText})});
page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
/* Die Frist der Seite (10000 ms) wird im Test auf 100 ms verkuerzt und festgehalten. */
await page.addInitScript(()=>{const timer=window.setTimeout.bind(window);window.deadlines=[];window.setTimeout=(fn,ms,...args)=>{if(ms===10000){window.deadlines.push(ms);return timer(fn,100,...args)}return timer(fn,ms,...args)}});
const chapter=()=>page.locator('.ci-company-intelligence');
try{
 await page.goto(consumerUrl(origin,'TESTA'));
 await waitingA;
 await page.evaluate(()=>{location.hash='#/TESTB/analyse'});
 await page.waitForFunction(cid=>document.querySelector('.ci-company-intelligence')?.dataset.companyId===cid,cids.TESTB,{timeout:30000});
 heldA();await page.waitForTimeout(300);
 assert.equal(abortedA,false,'navigation must not abort prepared data');
 assert.equal(await chapter().count(),1);
 assert.equal(await chapter().getAttribute('data-company-id'),cids.TESTB,'late issuer A must not replace issuer B');
 assert.equal(await chapter().getAttribute('data-state'),'AVAILABLE');
 assert.equal(await page.locator(CONSUMER_MAIN).getAttribute('aria-busy'),'false');
 await page.evaluate(()=>{window.deadlines.length=0;location.hash='#/TESTC/analyse'});
 await page.waitForFunction(()=>document.querySelector('.ci-company-intelligence')?.dataset.state==='UNAVAILABLE',null,{timeout:30000});
 assert.ok((await page.evaluate(()=>window.deadlines)).includes(10000),'production deadline remains 10 seconds');
 assert.equal(await chapter().getAttribute('aria-busy'),'false','no endless loading after the deadline');
 assert.ok(failures.length>=1&&failures.every(f=>f.url.endsWith(cids.TESTC+'.json')&&/ABORTED/.test(f.error)),'only the deliberate stalled request may fail: '+JSON.stringify(failures));
 assert.deepEqual(errors,[]);
 console.log('NAVIGATION_LIFECYCLE_PASS: no abort on navigation, no late issuer mutation, bounded timeout fail-closed (Aktienanalyse)');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
