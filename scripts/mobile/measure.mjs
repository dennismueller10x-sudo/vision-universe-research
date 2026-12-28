/** E5 mobile lab. Install Playwright outside the root; NODE_PATH=/tmp/e5-tools/node_modules.
 * node scripts/mobile/measure.mjs --root /tmp/release --out /tmp/before.json
 * Chromium executable: --browser /usr/bin/chromium. No production artifacts written.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {startServer} from './server.mjs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {accessGateDiagnostics} from '../company_intelligence/browser-diagnostics.mjs';
import {saubereDiagnose} from './gate-diagnose.mjs';
const arg = (n, fallback) => { const i = process.argv.indexOf(n); return i < 0 ? fallback : process.argv[i + 1]; };
const root = resolve(arg('--root', '.'));
const runs = Number(arg('--runs', 3)), windowMs = Number(arg('--window', 20000));
if (!Number.isInteger(runs) || runs < 1 || !Number.isFinite(windowMs) || windowMs < 1000) throw Error('Invalid runs/window');
const cpuRate=Number(arg('--cpu',4));
if(![1,2,4,6].includes(cpuRate))throw Error('Invalid --cpu (1, 2, 4 or 6)');
const fixedTime=arg('--time');
if(fixedTime&&!Number.isFinite(Date.parse(fixedTime)))throw Error('Invalid --time');
const cpuProfile=arg('--cpu-profile');
if(cpuProfile&&(!arg('--route')||runs!==1))throw Error('CPU profiling needs one route and one run');
const {chromium} = createRequire(import.meta.url)('playwright');
const defaultRoutes = ['/', '/quant/', '/quant/#/aktie/NVDA', '/technical/#/chart/NVDA', '/fundamental/#/NVDA', '/supertrader/', '/supertrader/stock/NVDA/', '/discover/', '/quant/musterdepots/', '/analysten/', '/mein-dashboard/'];
/* --routes a,b,c: eigene Liste (Live-Ladezeit); nur Pfade mit fuehrendem Schraegstrich, kein Schema und keine Adresse. */
const routes = arg('--routes') ? arg('--routes').split(',').map(r => { if (!/^\/[A-Za-z0-9_\-./#?=&]*$/.test(r)) throw Error('Invalid --routes entry'); return r; }) : defaultRoutes;
/* --expect <datei.json>: {"<route>": "<css-selektor>"}; ein Lauf ist nur gueltig, wenn die Zugangsmaske nicht steht und IRGENDEIN Element des Selektors (falls genannt) sichtbar ist. */
const expectMap = arg('--expect') ? JSON.parse(await readFile(resolve(arg('--expect')), 'utf8')) : {};
let gateState = null;
if (process.argv.includes('--gate')) {
 if (!process.env.RESEARCH_ACCESS_PASSWORD) throw Error('GATE_PASSWORD_MISSING');
 const {accessStateFor, STORAGE_KEY} = await import(new URL('../access-gate/build.mjs', import.meta.url));
 gateState = [STORAGE_KEY, JSON.stringify(accessStateFor(process.env.RESEARCH_ACCESS_PASSWORD))];
}
const server = await startServer(root);
const base = arg('--base-url', `http://127.0.0.1:${server.address().port}`);
const browser = await chromium.launch({executablePath:arg('--browser', undefined)});
const samples = [];
const cpuAffinity=await readFile('/proc/self/status','utf8').then(s=>s.match(/^Cpus_allowed_list:\s*(.*)/m)?.[1]||null).catch(()=>null);
const overlay = await readFile(resolve(root, 'mobile-code-overlay.json'), 'utf8').then(JSON.parse).catch(() => null);
const delivery = await readFile(resolve(root, 'release-delivery.json'), 'utf8').then(JSON.parse).catch(() => null);
try {
 for (const route of routes.filter(p => !arg('--route') || p === arg('--route'))) for (let run = 1; run <= runs; run++) {
  const context = await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',colorScheme:'light'});
  /* Zugangsmaske (nur mit --gate und gesetztem RESEARCH_ACCESS_PASSWORD): der Zustand lebt nur in diesem Browserkontext (localStorage per Init-Skript), nie in Ausgabe oder Bericht; dieses Skript zeichnet nichts auf ausser den Kennzahlen. */
  if (gateState) await context.addInitScript(([k, v, o]) => { try { if (location.origin === o) localStorage.setItem(k, v); } catch (e) { /* ohne Speicher */ } }, [...gateState, new URL(base).origin]);
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  if(fixedTime)await page.clock.setFixedTime(new Date(fixedTime));
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions', {offline:false,latency:150,downloadThroughput:1600000/8,uploadThroughput:750000/8,connectionType:'cellular4g'});
  await cdp.send('Emulation.setCPUThrottlingRate', {rate:cpuRate});
  await page.addInitScript(trackNumber => {
   const m = window.__e5 = {lcp:null,cls:0,shifts:[],tasks:[],firstNumber:null,numberText:null,lcpList:[]};
   /* Ereignisse der Seite mit Zeit (ms): zeigt, WAS eine zweite Zeichnung ausloest (Kurse, Waehrung, Route) und wann die Startseite fertig ist.
      Abgegriffen wird dispatchEvent (nicht addEventListener): die Zugangshuelle ersetzt das Dokument per document.open(), das entfernt Zuhoerer. */
   m.events = [];
   const dispatch = EventTarget.prototype.dispatchEvent;
   EventTarget.prototype.dispatchEvent = function (ev) { try { if (ev && /^(vu-fx-ready|vu-currency-change|vu-home-drawn|hashchange)$/.test(ev.type)) m.events.push({n: ev.type, t: Math.round(performance.now())}); } catch (e) { /* nie die Seite stoeren */ } return dispatch.call(this, ev); };
   window.addEventListener('hashchange', () => m.events.push({n: 'hashchange', t: Math.round(performance.now())}), true);
   let sum = 0, start = 0, last = 0;
   new PerformanceObserver(list => {for (const e of list.getEntries()) {m.lcp = e.startTime;m.lcpElement={tag:e.element?.tagName,id:e.element?.id,text:e.element?.textContent?.trim().slice(0,160),size:e.size,url:e.url};m.lcpList.push({t:Math.round(e.startTime),tag:e.element?.tagName,cls:String(e.element?.className||'').slice(0,40),par:String(e.element?.parentElement?.className||'').slice(0,40),size:e.size,len:(e.element?.textContent||'').trim().length});}}).observe({type:'largest-contentful-paint',buffered:true});
   new PerformanceObserver(list => {for (const e of list.getEntries()) if (!e.hadRecentInput) {if (e.startTime-last > 1000 || e.startTime-start > 5000) {sum=0;start=e.startTime;} sum+=e.value;last=e.startTime;m.shifts.push({at:e.startTime,value:e.value,sources:(e.sources||[]).map(s=>({node:(s.node?.nodeName||'')+'#'+(s.node?.id||'')+'.'+(typeof s.node?.className==='string'?s.node.className:''),previous:s.previousRect.toJSON(),current:s.currentRect.toJSON()}))});m.cls=Math.max(m.cls,sum);}}).observe({type:'layout-shift',buffered:true});
   new PerformanceObserver(list => m.tasks.push(...list.getEntries().map(e => ({start:e.startTime,duration:e.duration})))).observe({type:'longtask',buffered:true});
   // Explicit stock-head value; never count dates, navigation counts or a skeleton.
   function number() {
    const el=document.querySelector('.vu-shead-value');
    if (!el || !/\d/.test(el.textContent)) return;
    const r=el.getBoundingClientRect(), s=getComputedStyle(el);
    if (r.width && r.height && r.top < innerHeight && r.bottom > 0 && s.visibility!=='hidden' && s.display!=='none') {
     requestAnimationFrame(() => {if (m.firstNumber===null) {m.firstNumber=performance.now();m.numberText=el.textContent.trim();}});
     observer.disconnect();
    }
   }
   /* DIAG (nicht mergen): Zeitleiste der leeren Landkarte und der Schrift */
   m.diag=[];let lastD='';const dd=()=>{const e=document.querySelector('.qp-empty .qp-sm'),r=e&&e.getBoundingClientRect();let op=1,n=e;while(n&&n.nodeType===1){const c=getComputedStyle(n);op*=+c.opacity;if(c.visibility==='hidden')op=-1;n=n.parentElement;}const st=e?[Math.round(r.top),Math.round(r.width),Math.round(r.height),op,document.fonts.status,document.fonts.check('700 14px Inter')?1:0,e.ownerDocument===document?1:0].join(','):'none';if(st!==lastD){lastD=st;m.diag.push([Math.round(performance.now()),st]);}};const di=setInterval(()=>{dd();if(performance.now()>7000)clearInterval(di);},20);
   if(!trackNumber)return;
   const observer=new MutationObserver(number);observer.observe(document,{childList:true,subtree:true,characterData:true});
  },/^\/quant\/#\/aktie\/|^\/technical\/#\/chart\/|^\/fundamental\/#\/|^\/supertrader\/stock\//.test(route));
  const requests=[], current=new Map(), errors=[];
  cdp.on('Network.requestWillBeSent', e => {if (/^https?:/.test(e.request.url)) {const r={url:e.request.url,bytes:0};requests.push(r);current.set(e.requestId,r);}});
  cdp.on('Network.responseReceived', e => {const r=current.get(e.requestId);if(r) r.status=e.response.status;});
  cdp.on('Network.dataReceived', e => {const r=current.get(e.requestId);if(r) r.bytes+=e.encodedDataLength;});
  cdp.on('Network.loadingFinished', e => {const r=current.get(e.requestId);if(r) {r.bytes=e.encodedDataLength;r.finished=true;}});
  cdp.on('Network.loadingFailed', e => {const r=current.get(e.requestId);if(r) r.error=e.errorText;});
  page.on('pageerror', e => errors.push(e.message));
  if(cpuProfile){await cdp.send('Profiler.enable');await cdp.send('Profiler.start');}
  await page.goto(base+route, {waitUntil:'commit',timeout:60000});
  await page.waitForTimeout(windowMs);
  const marker = typeof expectMap[route] === 'string' ? expectMap[route] : null;
  const content=await page.evaluate(sel => {
   const gate=!!document.getElementById('research-access-gate');
   let found=null;
   if(sel){try{found=[...document.querySelectorAll(sel)].some(el=>{const r=el.getBoundingClientRect(),st=getComputedStyle(el);return !el.closest('[hidden]')&&st.visibility!=='hidden'&&st.display!=='none'&&r.width>0&&r.height>0;});}catch(e){found=false;}}
   return {gate,found};
  },marker);
  const metrics=await page.evaluate(() => {
   const m=window.__e5, fcp=performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
   return {...m,observedUntil:performance.now(),cls:fcp===null?null:m.cls,tasks:undefined,longTasks:m.tasks,resourceTimings:performance.getEntriesByType('resource').map(r=>({name:r.name,start:r.startTime,end:r.responseEnd,duration:r.duration,decodedBytes:r.decodedBodySize})),navigation:performance.getEntriesByType('navigation')[0]?.toJSON(),fcp,tbt:fcp===null?null:m.tasks.reduce((s,t)=>s+(fcp===null?0:Math.max(0,t.start+t.duration-Math.max(t.start+50,fcp))),0)};
  });
  if(cpuProfile){const {profile}=await cdp.send('Profiler.stop');await writeFile(resolve(cpuProfile),JSON.stringify(profile));}
  const sample={route,run,...metrics,gateShown:content.gate,contentFound:content.found,valid:!content.gate&&content.found!==false,requests:requests.length,bytes:requests.reduce((s,r)=>s+r.bytes,0),unfinished:requests.filter(r=>!r.finished&&!r.error).length,failures:requests.filter(r=>r.status>=400||r.error),errors,resources:requests};
  /* Ungueltiger Lauf mit Maske: Diagnose des Zugangszustands (kein Schluesselwert, kein Pruefwert), sie landet im Bericht. */
  if(!sample.valid&&sample.gateShown)sample.gateDiagnostics=saubereDiagnose(await accessGateDiagnostics(page));
  samples.push(sample);
  console.log(JSON.stringify({...sample,resources:undefined}));
  await context.close();
 }
 const median = a => {a=a.map(x=>x===null?Infinity:x).sort((a,b)=>a-b);const value=a[Math.floor(a.length/2)];return Number.isFinite(value)?value:null;};
 const rows=[...new Set(samples.map(s=>s.route))].map(route=> {const ss=samples.filter(s=>s.route===route);return {route,...Object.fromEntries(['lcp','cls','tbt','bytes','requests','firstNumber'].map(k=>[k,median(ss.map(s=>s[k]))])),incompleteRuns:ss.filter(s=>s.unfinished>0||s.lcp===null).length,invalidRuns:ss.filter(s=>s.valid===false).length,failedRuns:ss.filter(s=>s.failures.length||s.errors.length).length};});
 const result={schema:1,cpuProfile:!!cpuProfile,deliveryOverlay:overlay,sourceCommit:delivery?.sourceCommit ?? null,commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),browser:browser.version(),measuredAt:new Date().toISOString(),profile:{viewport:'390x844',downloadBps:1600000,uploadBps:750000,latencyMs:150,cpu:cpuRate,cpuAffinity,fixedTime:fixedTime||null,windowMs,runs,cache:'cold, SW blocked',root,base},note:'TBT lab proxy: long-task blocking after FCP until fixed observation end; not INP or Lighthouse TBT. Null firstNumber = no visible stock-head price within window. Bytes = CDP wire including headers; unfinished responses counted partially.',rows,samples};
 await writeFile(resolve(arg('--out','/tmp/e5-measurement.json')),JSON.stringify(result,null,2)+'\n');
 console.table(rows);
} finally {await browser.close();await new Promise(r=>server.close(r));}
