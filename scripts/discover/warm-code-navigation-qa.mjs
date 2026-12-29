// Vorwaermen und Seitenwechsel auf WebKit/iPhone (Monitor-Lauf 52393707855, europe-discover: 38 Seitenfehler „Fetch API cannot
// load … due to access control checks“). assets/site-navigation.js#warmCode holt nach der ersten Nutzeraktion im Hintergrund die
// Produktseiten und ihren Code. Wechselt die Seite, waehrend das laeuft, darf kein Abruf als Fehler der Seite enden.
// Ablauf: Discover laden, antippen, auf den ersten Vorwaerm-Abruf warten, sofort die Seite wechseln; pageerror muss leer bleiben.
//   node scripts/discover/warm-code-navigation-qa.mjs --url http://127.0.0.1:8765 [--engine webkit] [--runs 3]
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),pw=require('playwright');
const arg=n=>{const i=process.argv.indexOf(n);return i<0?null:process.argv[i+1];};
const base=arg('--url')||'http://127.0.0.1:8765',engine=arg('--engine')||'webkit',runs=Number(arg('--runs')||3);
const WARM=/[?&]v=[0-9a-f]{16}|^\/(quant|technical|elliott|screener|vorsorge|portfolios)\/$/;
const browser=await pw[engine].launch({headless:true}),results=[];
try{
  for(let run=1;run<=runs;run++){
    const {defaultBrowserType,...dev}=pw.devices['iPhone 13'];
    const ctx=await browser.newContext(engine==='webkit'?dev:{viewport:{width:390,height:844}}),page=await ctx.newPage();
    const r={run,errors:[],warmStarted:false};
    page.on('pageerror',e=>r.errors.push(String(e).slice(0,200)));
    let armed=false,resolveWarm;const warm=new Promise(res=>{resolveWarm=res;});
    page.on('request',q=>{const u=new URL(q.url());if(armed&&WARM.test(u.pathname+u.search)){r.warmStarted=true;resolveWarm();}});
    await page.goto(base+'/discover/',{waitUntil:'load'});await page.waitForTimeout(2500);
    armed=true;
    if(engine==='webkit')await page.touchscreen.tap(195,700);else await page.mouse.click(195,700);
    await page.evaluate(()=>window.scrollBy(0,120));
    await Promise.race([warm,page.waitForTimeout(25000)]);
    await page.waitForTimeout(150*run);/* mitten im Vorwaermen, je Lauf etwas spaeter */
    await page.goto(base+'/aktie/',{waitUntil:'load'});await page.waitForTimeout(3000);
    results.push(r);await ctx.close();
  }
}finally{await browser.close();}
console.log(JSON.stringify({engine,results}));
const bad=results.filter(r=>!r.warmStarted||r.errors.length);
if(bad.length){console.error('WARM_NAVIGATION_FAILED '+JSON.stringify(bad));process.exit(1);}
