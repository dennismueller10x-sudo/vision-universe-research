// DIAG (nicht mergen): Vorwaermen (assets/site-navigation.js#warmCode) auf WebKit/iPhone 13, Monitor-Lauf 52393707855:
// 38 pageErrors "Fetch API cannot load ... due to access control checks". Varianten: mit/ohne page.route (wie die Europa-QA),
// mit/ohne Service Worker; je Variante pageerror, console-Fehler, requestfailed und ein direkter fetch-Gegentest.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),pw=require('playwright');
const arg=n=>{const i=process.argv.indexOf(n);return i<0?null:process.argv[i+1];};
const base=arg('--url')||'http://127.0.0.1:8765',engine=arg('--engine')||'webkit';
const out=[];
for(const [name,route,sw] of [['route+sw',true,'allow'],['route,ohne-sw',true,'block'],['ohne-route+sw',false,'allow']]){
  const browser=await pw[engine].launch({headless:true});
  const {defaultBrowserType,...dev}=pw.devices['iPhone 13'];
  const ctx=await browser.newContext({...dev,serviceWorkers:sw});const page=await ctx.newPage();
  const r={name,pageErrors:[],console:[],failed:[],probe:null,swControlled:null};
  page.on('pageerror',e=>r.pageErrors.push(String(e).slice(0,200)));
  page.on('console',m=>{if(m.type()==='error')r.console.push(m.text().slice(0,200));});
  page.on('requestfailed',q=>r.failed.push([new URL(q.url()).pathname,q.failure()&&q.failure().errorText,q.resourceType()]));
  if(route)await page.route('**/*',x=>x.continue());
  try{
    await page.goto(base+'/discover/',{waitUntil:'load'});await page.waitForTimeout(3000);
    await page.goto(base+'/discover/',{waitUntil:'load'});await page.waitForTimeout(2000);
    r.swControlled=await page.evaluate(()=>!!(navigator.serviceWorker&&navigator.serviceWorker.controller));
    r.probe=await page.evaluate(async()=>{const t=async(u,o)=>{try{const x=await fetch(u,o);await x.arrayBuffer();return x.status;}catch(e){return String(e).slice(0,140);}};
      const css=(document.querySelector('link[rel=stylesheet][href*="?v="]')||{}).getAttribute?.call(document.querySelector('link[rel=stylesheet][href*="?v="]'),'href');
      return {quantPrio:await t('/quant/',{credentials:'same-origin',priority:'low'}),quant:await t('/quant/',{credentials:'same-origin'}),cssPrio:css?await t(css,{credentials:'same-origin',priority:'low'}):null,cssNoCors:css?await t(css,{credentials:'same-origin',mode:'no-cors'}):null};});
    await page.evaluate(()=>{try{localStorage.removeItem('vu-warm-code-v1');}catch(e){}});
    await page.touchscreen.tap(200,600);await page.mouse.wheel(0,300);
    await page.waitForTimeout(16000);
  }catch(e){r.error=String(e).slice(0,300);}
  out.push(r);await browser.close();
}
console.log('WARMDIAG '+JSON.stringify(out));
