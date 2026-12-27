#!/usr/bin/env node
import {navigate} from '../quality/browser-navigation.mjs';
// Real-browser checks; no fixture interception and no simulated market data.
// Browser QA of the one canonical Discover (/discover/, formerly served as /discover-v2/).
// Usage: node scripts/discover/browser-qa.mjs --url http://127.0.0.1:8765 --out /tmp/discover-qa
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {SPECS,waitRendered} from './direct-link-lib.mjs';
import {activeDefects, createRecorder} from './known-defects.mjs';
import {istErlaubter404,ladeShards,istErlaubterDatenzweig404,ladeDatenzweigPraefixe} from './qa-toleranz.mjs';
const require=createRequire(import.meta.url);
/* Shards des Supertrader-Kandidatenverzeichnisses: ein 404 fuer einen Titel ohne Shard ist kein Befund (scripts/discover/qa-toleranz.mjs). */
const sfShards=await ladeShards(readFile,import.meta.url);
const datenzweigPraefixe=await ladeDatenzweigPraefixe(readFile,import.meta.url);
const Reihen=require('../../discover/engines/reihen.js');
/* Ueberschriften der Startseiten-Plaetze (discover/ui/reihen.js) fuer den n-home-Reihenfolgevergleich. */
const NHOME_TITEL={'im-blick':'Top 10 heute','new-52-week-highs':'Neue Jahreshochs',themes:'Themenwelten',comeback:'Comeback?','langfristige-compounder':'Langfristige Compounder',ueberraschungen:'Kennt kaum jemand','bekannte-namen':'Bekannte Namen in Bewegung',strategies:'Strategien','breakout-watch':'Gerade in Bewegung'};
let playwright;
try{playwright=require('playwright');}catch{playwright=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');}
const arg=(key,otherwise)=>{const i=process.argv.indexOf('--'+key);return i<0?otherwise:process.argv[i+1];};
const base=arg('url','http://127.0.0.1:8765').replace(/\/$/,'');
const out=arg('out','/tmp/discover-qa');await mkdir(out,{recursive:true});
const engine=arg('engine','chromium');assert(['chromium','webkit'].includes(engine));
const browser=await playwright[engine].launch({headless:true,...(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH||undefined}:{})});
/* WebKit meldet einen beim Seitenwechsel oder Neuladen abgebrochenen Abruf als Seitenfehler "<url> due to access control
   checks.", auch wenn die Seite den Fehler abfaengt (.catch). Gleiche Herkunft kann keinen echten CORS-Fehler haben.
   Solche Meldungen zaehlen nur nicht, wenn genau dieser Abruf nachweislich abgebrochen wurde (requestfailed); jede andere
   Meldung bleibt ein Fehler. Anlass: 09./10.12.2026 rot auf main und PRs (reel-content/CSCO.json, hedgefonds/data/stocks,
   discover-series-long/ref_CSCO.json), obwohl quiet() vor jedem reload wartet. */
const abgebrochen=new Set();
const merkeAbbruch=r=>{try{const u=new URL(r.url());if(u.origin===new URL(base).origin)abgebrochen.add(u.pathname);}catch{}};
const istAbbruchMeldung=(message,pfade)=>{const m=/[^\s/]+(\/\S*?)(?:\?\S*)? due to access control checks\.$/.exec(String(message||''));return Boolean(m&&pfade.has(m[1]));};
const checks=[],errors=[],shots=[],performance=[],accessibility=[],firstScreenEvidence=[],interactionEvidence=[],screenshotEvidence=[],designEvidence=[];
let axePath;try{axePath=require.resolve('axe-core/axe.min.js');}catch{}
async function a11y(page,key){if(!axePath)throw Error('axe-core required for accessibility gate');await page.addScriptTag({path:axePath});const result=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));accessibility.push({key,violations:result.violations,incomplete:result.incomplete});assert.deepEqual(result.violations.filter(v=>['critical','serious'].includes(v.impact)).map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);}
async function check(name,fn){const started=Date.now();try{await fn();checks.push({name,pass:true,milliseconds:Date.now()-started});}catch(e){checks.push({name,pass:false,milliseconds:Date.now()-started,error:e.message});}}
/* Hell ist vollständig hell (Owner 16.11.2026: „wenn ich auf hell den Schalter umlege, dann muss natürlich auch alles hell sein“):
   Flächen, die im Dunkeln fast schwarz sind, sind im Hellen hell. Geprüft wird dann WCAG-Kontrast (≥ 4,5:1) der Schrift auf der Fläche;
   halbtransparente Flächen werden über den Seitengrund gelegt. */
function rgba(value){const c=(String(value).match(/[\d.]+/g)||[]).map(Number);return c.length<3?null:{r:c[0],g:c[1],b:c[2],a:c.length>3?c[3]:1};}
function over(top,under){const t=rgba(top),u=rgba(under)||{r:255,g:255,b:255,a:1};if(!t)return u;return {r:t.r*t.a+u.r*(1-t.a),g:t.g*t.a+u.g*(1-t.a),b:t.b*t.a+u.b*(1-t.a),a:1};}
function relLum(c){const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);}
function contrast(fg,bg,under){const b=over(bg,under),f=over(fg,`rgb(${b.r}, ${b.g}, ${b.b})`);const l1=relLum(f),l2=relLum(b);return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);}
function meanLum(value,under){const c=over(value,under);return (c.r+c.g+c.b)/3;}
async function screenshot(page,name){
 // Use the same actual clipping semantics as the canonical lazy loader.
 // Bounding boxes alone count cards hidden above a scroll container as visible.
 let readinessError=null;
 try{
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.dx-lazy-media[data-loading]')).some(node=>{
   let r=node.getBoundingClientRect(),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
   for(let p=node.parentElement;p&&right>left&&bottom>top;p=p.parentElement){const s=getComputedStyle(p);if(s.overflowX!=='visible'||s.overflowY!=='visible'){r=p.getBoundingClientRect();left=Math.max(left,r.left);right=Math.min(right,r.right);top=Math.max(top,r.top);bottom=Math.min(bottom,r.bottom);}}
   return right>left&&bottom>top;
  }),{},{timeout:15000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 }catch(error){readinessError=error.message;checks.push({name:name+' screenshot visible artwork readiness',pass:false,error:readinessError});}
 const pending=await page.evaluate(()=>Array.from(document.querySelectorAll('.dx-lazy-media[data-loading]')).map(node=>({symbol:node.dataset.symbol,bounds:node.getBoundingClientRect().toJSON(),clippingAncestors:Array.from((function*(n){for(let p=n.parentElement;p;p=p.parentElement)yield p;})(node)).filter(parent=>{const style=getComputedStyle(parent);return style.overflowX!=='visible'||style.overflowY!=='visible';}).map(parent=>({className:parent.className,bounds:parent.getBoundingClientRect().toJSON(),overflow:getComputedStyle(parent).overflow}))})));
 screenshotEvidence.push({name,readinessError,pending});
 const path=out+'/'+name+'.png';try{await page.screenshot({path,fullPage:false});shots.push(path);}catch(error){checks.push({name:name+' screenshot capture',pass:false,error:error.message});}
}
async function waitCounter(page,index){await page.waitForFunction(i=>new RegExp('^'+i+'\\s+von\\s','i').test(document.querySelector('.dx-feed-zaehler')?.textContent?.trim()||''),index);}
async function visibleFeedStock(page){/* Redesign D05: eine Karte je Aktie. */return page.locator('.dv3-card[data-symbol]').evaluate(n=>({index:Number(n.dataset.index),symbol:n.dataset.symbol}));}
async function premiumMobileAudit(page,key){

 const material=await page.evaluate(()=>{
  const css=n=>getComputedStyle(n),rgb=value=>(value.match(/[\d.]+/g)||[]).slice(0,4).map(Number);
  const luminance=value=>{const c=rgb(value);return c.length<3?null:(c[0]+c[1]+c[2])/3;};
  /* UI-Vereinheitlichung 10/2026: Kopf und Dock sind die gemeinsame
     Vision-Universe-Shell (vu-navigation, #vu-dock - beide im Shadow DOM). Rahmen nach App-Konzept 2 (11/2026):
     das Dock ist Home · Discover · [Universe] · News · Ich; der aktive Platz traegt Lime als Schriftfarbe. */
  const body=css(document.body),main=css(document.querySelector('.v2-main')),bar=css(document.querySelector('vu-navigation').shadowRoot.querySelector('header'));
  const host=document.getElementById('vu-dock'),dock=host.shadowRoot.querySelector('nav'),ds=css(dock),db=dock.getBoundingClientRect();
  const active=dock.querySelector('[aria-current=page]'),as=active&&css(active);
  const idle=dock.querySelector('a:not([aria-current])');
  return {theme:document.documentElement.getAttribute('data-theme'),bodyBackground:body.backgroundColor,mainBackground:main.backgroundColor,barBackground:bar.backgroundColor,
   pureWhite:[body.backgroundColor].every(v=>{const c=rgb(v);return c[0]===255&&c[1]===255&&c[2]===255;})&&luminance(bar.backgroundColor)>=250,
   dock:{box:db.toJSON(),position:css(host).position,bottom:innerHeight-db.bottom,left:db.left,right:innerWidth-db.right,borderRadius:parseFloat(ds.borderRadius),border:parseFloat(ds.borderTopWidth)||0,background:ds.backgroundColor,luminance:luminance(ds.backgroundColor),boxShadow:ds.boxShadow,ink:idle&&css(idle).color},
   active:{label:active&&active.textContent.trim(),background:as&&as.backgroundColor,color:as&&as.color,luminance:as&&luminance(as.color)}};
 });
 designEvidence.push({key,type:'premium-material',...material});
 assert(material.pureWhite,'Light neutral canvas/header must be pure white: '+JSON.stringify(material));
 assert.equal(material.dock.position,'fixed');assert(material.dock.left>=6&&material.dock.right>=6,'Dock must float inside viewport');assert(material.dock.bottom>=6&&material.dock.bottom<=16,'Dock must float just above the visible viewport edge: '+material.dock.bottom);assert(material.dock.borderRadius>=20,'Dock lacks capsule geometry');if(material.theme==='dark')assert(material.dock.luminance!==null&&material.dock.luminance<40,'Dock must be the solid near-black Vision Universe surface');
 else{/* Hell (Owner 16.11.2026): helle Leiste, Schrift mit Kontrast ≥ 4,5:1. */const lum=meanLum(material.dock.background,material.bodyBackground),ratio=contrast(material.dock.ink,material.dock.background,material.bodyBackground);
  assert(lum>=230&&ratio>=4.5,'Light dock must be a light surface with readable labels: '+JSON.stringify({lum,ratio,dock:material.dock}));}/* Prototyp App-Konzept 2: das Dock hebt sich mit einer feinen hellen Kante (1 px) ab, nicht mit einem Schatten. */assert(!/^none$/.test(material.dock.boxShadow)||material.dock.border>=1,'Dock needs depth (shadow or hairline edge)');if(material.theme==='dark')assert(material.active.label==='Discover'&&material.active.luminance!==null&&material.active.luminance>80&&/^rgb\(200, 245, 49\)$/.test(material.active.color),'Active dock place must be Discover in the signal lime: '+JSON.stringify(material.active));
 /* Hell: aktiver Platz in dunklem Gruen #4f6b00 (Lime hat auf Weiss keinen lesbaren Kontrast). */
 else assert(material.active.label==='Discover'&&/^rgb\(0, 0, 0\)$/.test(material.active.color)&&contrast(material.active.color,material.dock.background,material.bodyBackground)>=4.5,'Active dock place must be Discover in black on the light dock (Owner 22.11.2026: kein Dunkelgrün): '+JSON.stringify(material.active));

 /* App-Konzept 2 (Prototyp „v-discover“, Owner 15.11.2026 „1:1 wie im Prototyp“): oben die Aktie des Tages (Billboard), direkt danach die Reiter
    im Inhalt, dann in der Reihenfolge des Prototyps Top 10 heute, Themen, Neue Jahreshochs, Was sich heute bewegt, Langfristige Compounder
    („Weiter ansehen“ nur mit angesehenen Aktien, davor), dann wie im Prototyp „Wie steht die Börse?“ und „Alle N Reihen“. Die uebrigen Reihen
    der Startseite folgen danach in der Reihenfolge von Reihen.homePlan. Nur Weiss, Schwarz, Neongruen und Graustufen (kein Rot, kein Gruen). */
 await page.waitForFunction(()=>document.querySelector('.dr-sec--top10 .dr-poster'),null,{timeout:15000}).catch(()=>{});
 const top=await page.evaluate(()=>Array.from(document.querySelectorAll('.v2-journey > :not(h1)')).map(n=>n.classList.contains('dr-bb')?'billboard':n.classList.contains('dr-sec--recent')?'recent':n.classList.contains('dr-sec--top10')?'top10':n.classList.contains('dr-sec--themes')?'themes':n.classList.contains('dp-moves')?'moves':n.classList.contains('dr-reel')?'reel':n.dataset.row||n.className).filter(x=>x!=='recent').slice(0,6));
 /* Owner 22.11.2026 (Menü im Kopf): keine Reiter im Inhalt mehr; nach der Aktie des Tages folgen direkt die Blöcke. *//* Owner 07.12.2026: „Reel des Tages“ direkt nach den Top 10. */assert.deepEqual(top,['billboard','top10','reel','themes','new-52-week-highs','moves'],'n-home: oben die Aktie des Tages, dann die Bloecke des Prototyps: '+top.join(' | '));
 const order=await page.locator('.v2-journey > section .dr-head h2').allTextContents();
 const proto=order.filter(t=>t!=='Weiter ansehen').slice(0,5);
 assert.deepEqual(proto.map(t=>t.replace(/^\d+ Themen$/,'N Themen')),['Top 10 heute','N Themen','Neue Jahreshochs','Was sich heute bewegt','Langfristige Compounder'],'Bloecke des Prototyps in seiner Reihenfolge: '+order.join(' | '));
 /* Die uebrigen Reihen: Grundreihenfolge (keine Reihe mit neuen Treffern) bleibt Vertrag; die erwartete Reihenfolge der ausgelieferten Seite
    rechnet dieselbe Regel wie die Seite (Reihen.homePlan, Regel 3 „Reihen mit neuen Treffern ruecken nach oben“) aus der ausgelieferten meta.json. */
 const basis=['Comeback?','Kennt kaum jemand','Bekannte Namen in Bewegung','Strategien','Gerade in Bewegung'];
 const homeMeta=await page.evaluate(async()=>(await fetch('/discover/data/meta.json',{cache:'no-store'})).json());
 const planTitel=(fresh,avail=Reihen.available(homeMeta))=>Reihen.homePlan(avail,{fresh}).map(s=>NHOME_TITEL[s.row||s.kind]).filter(t=>basis.includes(t));
 /* Grundreihenfolge ist ein Vertrag der Regel, nicht des Tagesstands: geprueft mit allen Reihen verfuegbar. Am 25.12.2026 fehlte
    „Gerade in Bewegung“ im Live-Stand (Feiertags-Bar, keine Volumen-Ausbrueche), die Reihenfolge der Regel war unveraendert. */
 assert.deepEqual(planTitel([],new Proxy({},{get:()=>1})),basis,'n-home Grundreihenfolge (Reihen.homePlan ohne neue Treffer)');
 const expected=planTitel(Reihen.freshRows(homeMeta)),rest=order.slice(order.indexOf('Langfristige Compounder')+1);
 assert.deepEqual(rest.filter(t=>expected.includes(t)),expected.filter(t=>rest.includes(t)),'n-home section order: '+order.join(' | ')+' (erwartet: '+expected.join(' | ')+')');
 for(const must of ['Top 10 heute','Strategien','Wie steht die Börse?'])assert(order.includes(must),'n-home without '+must+': '+order.join(' | '));
 assert.equal(order[order.indexOf('Langfristige Compounder')+1],'Wie steht die Börse?','Prototyp: Wie steht die Börse? direkt nach den Compoundern: '+order.join(' | '));
 assert(order.indexOf('Strategien')>order.indexOf('Wie steht die Börse?'),'Die uebrigen Reihen folgen nach Wie steht die Börse? und Alle Reihen: '+order.join(' | '));
 assert(await page.evaluate(()=>{const m=document.querySelector('.dr-sec--markt'),r=document.querySelector('.v2-journey > .dp-rows');return !!(m&&r&&m.nextElementSibling===r);}),'Alle N Reihen direkt nach Wie steht die Börse?');
 /* Owner 21.11.2026: drei weitere Schienen und der Kopf „Alle N Reihen“; mit „Weiter ansehen“ und „Mehr aus …“ höchstens 20. Ende = Swipe-Kasten. */
 assert(order.length<=20,'At most 20 sections on the home page: '+order.length);
 assert(await page.evaluate(()=>{const j=document.querySelector('.v2-journey'),last=j&&j.lastElementChild;return !!(last&&last.classList.contains('dr-sec--end')&&last.children.length===1&&last.querySelector('.dv3-swipecard')&&!j.querySelector('.dp-end'));}),'Startseite endet mit dem Swipe-Kasten (ohne Weiter und Hinweis)');
 const palette=await page.evaluate(()=>{const rgb=v=>(v.match(/[\d.]+/g)||[]).slice(0,3).map(Number),hue=c=>{const [r,g,b]=c,mx=Math.max(r,g,b),mn=Math.min(r,g,b);return mx-mn;};
  const lime=c=>c[0]===200&&c[1]===245&&c[2]===49,grey=c=>hue(c)<=8;
  return {pills:Array.from(document.querySelectorAll('.v2-journey .vu-chg')).filter(n=>!n.closest('.dp-idx')).map(n=>rgb(getComputedStyle(n).backgroundColor)).filter(c=>!(lime(c)||grey(c))),
   day:Array.from(document.querySelectorAll('.v2-journey .dp-idx .vu-chg:not(.vu-chg--flat)')).map(n=>({down:n.classList.contains('vu-chg--down'),c:rgb(getComputedStyle(n).backgroundColor)}))};});
 assert.deepEqual(palette.pills,[],'Price pills must be lime or ink, never red/green: '+JSON.stringify(palette.pills));
 /* Ausnahme Tagesbewegung (Owner 15.11.2026): rot (#c4281c) bei Minus, neongruen bei Plus. */
 for(const d of palette.day)assert.deepEqual(d.c,d.down?[196,40,28]:[200,245,49],'Tagesbewegung als Pille: rot bei Minus, neongruen bei Plus: '+JSON.stringify(palette.day));
 for(const sel of ['.dr-sec--markt','.dr-sec--top10','.dr-sec--strat','.dv3-swipecard']){const n=page.locator(sel).first();if(await n.count()){await n.scrollIntoViewIfNeeded();await screenshot(page,key+'-home'+sel.replace(/[^a-z]+/g,'-'));}}
 designEvidence.push({key,type:'d01-order',order});
}
// Bekannte, unveraenderte Datenfehler (known-defects.json): ausserhalb von try, weil der Bericht nach dem Lauf sie zusammenfasst.
const known=createRecorder(activeDefects());
try{
await check('Discover views draw price lines with the one chart (C06)',async()=>{const source=await readFile(new URL('../../discover/ui/v3.js',import.meta.url),'utf8');assert(source.includes('VUChart.sparkline'),'D01-D08 must draw price lines with assets/vu-chart.js');assert(!/#(?:e4382f|d93a30|5cc850|1e8433)/i.test(source),'Red/green colours are not part of the redesign');});
for(const width of (engine==='webkit'?[390]:[320,390,1440]))for(const colorScheme of (engine==='webkit'?['dark']:['light','dark'])){
 const ctx=await browser.newContext({viewport:{width,height:width<500?844:900},colorScheme,hasTouch:width<500,isMobile:width<500,deviceScaleFactor:1});
 await ctx.addInitScript(()=>{window.__dv2Vitals={cls:0,longTasks:0,longTaskMs:0,shiftSources:[]};try{new PerformanceObserver(list=>list.getEntries().forEach(e=>{if(!e.hadRecentInput){window.__dv2Vitals.cls+=e.value;window.__dv2Vitals.shiftSources.push({value:e.value,sources:(e.sources||[]).map(s=>({node:s.node?.className||s.node?.tagName,previousRect:s.previousRect,currentRect:s.currentRect}))});}})).observe({type:'layout-shift',buffered:true});new PerformanceObserver(list=>list.getEntries().forEach(e=>{window.__dv2Vitals.longTasks++;window.__dv2Vitals.longTaskMs+=e.duration;})).observe({type:'longtask',buffered:true});}catch{}});
 const page=await ctx.newPage();const key=width+'-'+colorScheme+(engine==='webkit'?'-webkit':'');
 page.on('pageerror',e=>errors.push({key,message:e.message}));page.on('requestfailed',merkeAbbruch);
 /* Offene Abrufe der Seite zählen: Ein Hash-Wechsel wartet in Playwright nicht auf networkidle, ein reload direkt danach bricht
    laufende Abrufe ab (WebKit meldet sie als Seitenfehler „access control checks“). Vor jedem reload erst ruhig werden lassen. */
 const inflight=new Set();page.on('request',r=>inflight.add(r));page.on('requestfinished',r=>inflight.delete(r));page.on('requestfailed',r=>inflight.delete(r));
 const quiet=async()=>{const end=Date.now()+15000;let since=0;while(Date.now()<end){if(inflight.size===0){if(!since)since=Date.now();else if(Date.now()-since>=400)return;}else since=0;await page.waitForTimeout(50);}};
 const bad=[];page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!(sfShards&&istErlaubter404({status:r.status(),url:r.url()},sfShards))&&!istErlaubterDatenzweig404({status:r.status(),url:r.url()},datenzweigPraefixe))bad.push({status:r.status(),url:r.url()});});
 const entryStarted=Date.now();await navigate(page,base+'/discover/',{waitUntil:'domcontentloaded'});await page.locator('.v2-hero-track [data-symbol]').first().waitFor({state:'visible'});
 // Measure the cold Home entry before unrelated settings, theme and reload checks.
 await check(key+' five-second entry heuristic',async()=>{const text=await page.locator('body').innerText();assert(/Aktien/.test(text)&&/Nr\. 1 heute/i.test(text),'Entry does not explain the purpose');const viewport=page.viewportSize();/* App-Konzept 2: der erste Bildschirm ist die Aktie des Tages mit „Ansehen“ und den Reitern im Inhalt (die Suche steht im Kopf des Rahmens). */const targets=[['purpose',page.locator('.v2-hero-track .dp-hero__id h2').first()],['open',page.locator('.v2-hero-track .dp-btn').first()],['areas',page.locator('vu-navigation').locator('button.world')]];const bounds=[];for(const [label,target] of targets){const box=await target.boundingBox();assert(box&&box.width>0&&box.height>0,label+' missing');assert(box.x>=0&&box.y>=(label==='areas'?0:70)&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height-75,label+' outside unobstructed first viewport');bounds.push({label,...box});}const milliseconds=Date.now()-entryStarted;firstScreenEvidence.push({key,milliseconds,bounds});assert(milliseconds<=5000,'First-screen content took '+milliseconds+' ms locally');});
 /* Owner 25.12.2026: Standard ist hell, unabhaengig vom Geraeteschema; Dunkel bleibt waehlbar und gespeichert (naechste Pruefung). */
 await check(key+' fresh visit starts light regardless of device scheme',async()=>{
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  assert.equal(await page.locator('html').getAttribute('data-theme-mode'),'light');
  assert.equal(await page.locator('vu-navigation').getAttribute('theme'),'light');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#ffffff');
 });
 if(width===390)await check(key+' dark setting is explicit and persists',async()=>{
  await navigate(page,base+'/discover/#/settings',{waitUntil:'domcontentloaded'});
  const choices=page.locator('.v2-settings-choices button');await choices.first().waitFor();
  assert.deepEqual(await choices.allTextContents(),['Hell','Dunkel']);
  await choices.getByText('Dunkel').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.locator('.v2-settings-choices button').getByText('Hell').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await navigate(page,base+'/discover/',{waitUntil:'domcontentloaded'});
  await page.locator('.v2-hero-track [data-symbol]').first().waitFor({state:'visible'});
 });
 await check(key+' canonical page is indexable',async()=>{const robots=page.locator('meta[name=robots]');assert(!(await robots.count())||!(await robots.getAttribute('content')).includes('noindex'),'canonical /discover/ must not be noindex');});
 await check(key+' main visible',async()=>assert(await page.locator('main').isVisible()));
 await check(key+' no horizontal page overflow',async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)));
 /* App-Konzept 2 (Owner 16.11.2026): Aktien-Elemente öffnen die Vorschau (data-vu-stock) und zielen auf /aktie/#/<T>; Wege innerhalb der alten Seite (#/s/…) zählen weiter. */
 await check(key+' stock discovery links',async()=>assert(await page.locator('main a[href*="/s/"], main a[data-vu-stock][href^="/aktie/#/"]').count()>=4));
 await check(key+' visible controls named',async()=>{const missing=await page.locator('main button').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length&&!((n.getAttribute('aria-label')||n.textContent||'').trim())).map(n=>n.outerHTML));assert.deepEqual(missing,[]);});
 await check(key+' document structure',async()=>{assert.equal(await page.locator('main').count(),1);assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('html').getAttribute('lang'),'de');});
 await page.waitForLoadState('networkidle');
 performance.push({view:'home',key,...await page.evaluate(()=>({resources:performance.getEntriesByType('resource').map(r=>({url:r.name,bytes:r.decodedBodySize,duration:r.duration})),navigation:performance.getEntriesByType('navigation').map(r=>({domContentLoaded:r.domContentLoadedEventEnd,load:r.loadEventEnd})),domNodes:document.querySelectorAll('*').length}))});
 // Discovery 2.1 redesign: +themes.js (Katalog der 40 Themenwelten) and the compact tile layer.
 await check(key+' incremental view resource budget',async()=>{const resources=performance.at(-1).resources.filter(r=>/^\/discover\/(app|home|detail|themes)\.(js|css)$/.test(new URL(r.url).pathname));assert(resources.reduce((n,r)=>n+r.bytes,0)<=180000,'New view scripts/styles exceed 180 KB decoded');assert(resources.length<=12,'New view adds more than 12 requests');});
 await check(key+' stable first render performance',async()=>{const metrics=await page.evaluate(()=>({...window.__dv2Vitals,domNodes:document.querySelectorAll('*').length}));performance.at(-1).vitals=metrics;assert(metrics.cls<=.15,'Cumulative layout shift exceeds 0.15: '+metrics.cls);assert(metrics.domNodes<=3000,'Initial home DOM is too large: '+metrics.domNodes);assert(metrics.longTaskMs<=1800,'First render accumulated excessive long tasks: '+metrics.longTaskMs);});
 await check(key+' home accessibility',()=>a11y(page,key+'-home'));
 await check(key+' shared menu separates Discover from platform products',async()=>{
  const nav=page.locator('vu-navigation');
  // Menue (Mockup N3): Raster der Produkte, darunter die Unterseiten der aktuellen Welt.
  const destinations=await nav.locator('.here-links a').evaluateAll(nodes=>nodes.map(n=>({label:n.textContent.trim(),href:n.getAttribute('href')})));
  assert.deepEqual(destinations.map(x=>x.label),['Übersicht','Themen','Strategien','Swipen','Suchen','Märkte','Watchlist','Alle Reihen']);
  assert.deepEqual(destinations.map(x=>x.href),['/discover/#/','/discover/#/welten','/discover/#/strategien','/discover/#/einzeln/US_REAL','/discover/#/suche','/discover/#/maerkte','/discover/#/watchlist','/discover/#/reihen']);
  assert.equal(await nav.locator('.tile[data-group="discover"]').getAttribute('href'),'/discover/#/');
  assert.equal(await nav.locator('a[href="/discover-v2/"]').count(),0);
  /* Gemeinsame Shell (Redesign C01): links die Welt (Discover), rechts „i“, Datenstand, Suche und Mein Bereich (atlas = rechtester Knopf); das
     globale Menue „Dein Universe“ oeffnet der runde Universe-Knopf in der Mitte des Docks (#vu-dock). */
  const header=await nav.evaluate(n=>{const root=n.shadowRoot,world=root.querySelector('.world'),w=world.getBoundingClientRect(),atlas=root.querySelector('.hb.search').getBoundingClientRect();return {viewport:innerWidth,world:w.toJSON(),worldName:world.querySelector('.world-name').textContent.trim(),worldHidden:world.hidden,atlas:atlas.toJSON(),toggle:getComputedStyle(root.querySelector('.toggle')).display};});
  assert(!header.worldHidden&&header.worldName==='Discover','Header does not show the Discover world: '+JSON.stringify(header));
  assert(header.world.left>=0&&header.atlas.right<=header.viewport&&header.atlas.left>=header.world.right,'Header overflows: '+JSON.stringify(header));
  assert.equal(header.toggle,'none','Redundant header menu button on a page with product dock');
  const menu=page.locator('#vu-dock button.menu');
  await menu.click();
  try{
   await page.waitForFunction(()=>{const p=document.querySelector('vu-navigation').shadowRoot.querySelector('.panel').getBoundingClientRect();return p.left>=-1&&p.right<=innerWidth+1;},null,{timeout:3000});
   const panel=await nav.evaluate(n=>{const root=n.shadowRoot,p=root.querySelector('.panel').getBoundingClientRect();return {left:p.left,right:p.right,columns:getComputedStyle(root.querySelector('.here-links')).gridTemplateColumns.split(' ').length,locked:document.documentElement.classList.contains('vu-menu-open'),dockInert:document.getElementById('vu-dock').inert};});
   assert(panel.columns===1,'Mobile menu uses columns: '+JSON.stringify(panel));
   assert(panel.locked&&panel.dockInert,'Menu must lock page scroll and take the dock out of focus order: '+JSON.stringify(panel));
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('vu-navigation').hasAttribute('open'),null,{timeout:3000});
   assert(await menu.evaluate(n=>n.getRootNode().activeElement===n),'Focus must return to the dock menu button');
  }finally{await nav.evaluate(n=>{if(n.hasAttribute('open'))n.shadowRoot.querySelector('.close').click();});}
 });
 if(engine==='chromium'&&width===390&&colorScheme==='light')await check('platform home mobile menu stays in viewport',async()=>{
  const home=await ctx.newPage();
  try{
   await home.goto(base+'/',{waitUntil:'domcontentloaded'});
   /* Seit 06.10.2026 traegt die Startseite ihren eigenen Landingpage-Kopf
      (<meta name="vu-navigation" content="none">) statt der Plattform-Navigation. */
   /* Seit 11.11.2026 (Owner 10.11.2026: Rechtliches nur im Menue) traegt die Startseite zusaetzlich das zentrale Menue
      ohne zweiten Kopf (<vu-navigation menu-only>); ein vollstaendiger Plattform-Kopf bleibt ausgeschlossen. */
   assert.equal(await home.locator('vu-navigation:not([menu-only])').count(),0,'Landing page must not stack the platform header on its own');
   /* Redesign 2027 (E01): Kopf header.hd mit .hd-logo; bis dahin #lp-head mit .lp-logo. */
   const bounds=await home.locator('#lp-head, header.hd').first().evaluate(n=>{const logo=n.querySelector('.lp-logo, .hd-logo').getBoundingClientRect();return {viewport:innerWidth,logo:logo.toJSON(),overflow:document.documentElement.scrollWidth-innerWidth};});
   assert(bounds.logo.left>=0&&bounds.logo.right<=bounds.viewport&&bounds.overflow<=1,'Landing header overflows: '+JSON.stringify(bounds));
  }finally{await home.close();}
 });
 await screenshot(page,key+'-home');
 await check(key+' hero horizontal exploration',async()=>{
  const track=page.locator('.v2-hero-track');assert(await track.locator('[data-symbol]').count()>=2,'Hero needs another canonical stock');
  // Discovery 2.1: the hero image sits above the rail, so the rail may start below the first mobile viewport.
  await track.scrollIntoViewIfNeeded();
  const evidence=()=>track.evaluate(n=>{const b=n.getBoundingClientRect();return {scrollLeft:n.scrollLeft,clientWidth:n.clientWidth,cards:Array.from(n.querySelectorAll('[data-symbol]')).map(c=>{const r=c.getBoundingClientRect();return {symbol:c.dataset.symbol,visibleWidth:Math.max(0,Math.min(r.right,b.right)-Math.max(r.left,b.left))};}).sort((a,b)=>b.visibleWidth-a.visibleWidth)};});
  const before=await evidence();
  const needsScroll=await track.evaluate(n=>n.scrollWidth>n.clientWidth+1);
  if(!needsScroll){assert(before.cards.slice(0,4).every(c=>c.visibleWidth>0),'Desktop rail must show further Discover stocks');}
  else if(width<500&&engine==='chromium'){
   const box=await track.boundingBox();const y=Math.min(box.y+box.height*.55,page.viewportSize().height-140);const start=box.x+box.width*.85,end=box.x+box.width*.15;
   const touch=await ctx.newCDPSession(page);await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y}]});
   for(let step=1;step<=10;step++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start+(end-start)*step/10,y}]});
   await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touch.detach();
  }else await track.evaluate(n=>{const cards=n.querySelectorAll('[data-symbol]');n.scrollTo({left:cards[1].offsetLeft-cards[0].offsetLeft,behavior:'instant'});});
  if(needsScroll){await page.waitForFunction(symbol=>{const n=document.querySelector('.v2-hero-track'),b=n.getBoundingClientRect();return Array.from(n.querySelectorAll('[data-symbol]')).map(c=>{const r=c.getBoundingClientRect();return {symbol:c.dataset.symbol,visible:Math.max(0,Math.min(r.right,b.right)-Math.max(r.left,b.left))};}).sort((a,b)=>b.visible-a.visible)[0]?.symbol!==symbol;},before.cards[0].symbol);
   const after=await evidence();assert(after.scrollLeft>before.scrollLeft,'Hero did not scroll horizontally');assert.notEqual(after.cards[0].symbol,before.cards[0].symbol,'Hero visible company did not change');interactionEvidence.push({key,type:'hero-swipe',input:width<500&&engine==='chromium'?'native-touch':'native-scroll',before,after});}
  await screenshot(page,key+'-hero-next');
 });
 await page.evaluate(()=>scrollTo(0,innerHeight));await screenshot(page,key+'-discovery');
 await check(key+' responsive navigation remains reachable',async()=>{
  const nav=page.locator('#vu-dock nav');const state=await nav.evaluate(n=>({box:n.getBoundingClientRect().toJSON(),position:getComputedStyle(n.getRootNode().host).position,paddingBottom:parseFloat(getComputedStyle(n).paddingBottom),height:innerHeight,labels:Array.from(n.querySelectorAll('a,button')).map(a=>({label:a.textContent.trim()||a.getAttribute('aria-label'),width:a.getBoundingClientRect().width,height:a.getBoundingClientRect().height,current:a.getAttribute('aria-current')}))}));
  assert.deepEqual(state.labels.map(i=>i.label),['Home','Discover','Alle Module','News','Ich']);assert.deepEqual(state.labels.filter(i=>i.current==='page').map(i=>i.label),['Discover'],'Dock must mark Discover inside Discover');
  /* Owner 22.11.2026 (Menü im Kopf): keine Reiterzeile und keine Reiter im Inhalt. Oben links stehen Modul und Bereich; ein Tipp öffnet
     alle Bereiche von Discover, der aktuelle ist markiert. */
  const head=await page.evaluate(()=>{const r=document.querySelector('vu-navigation').shadowRoot,vis=n=>!!n&&!n.hidden&&n.getClientRects().length>0&&getComputedStyle(n).display!=='none';
   return {name:r.querySelector('.world-name').textContent.trim(),area:r.querySelector('.world-area').textContent.trim(),strip:vis(r.querySelector('nav.tabs')),inTabs:document.querySelectorAll('.dp-tabs').length,grid:vis(r.querySelector('.hb.grid'))};});
  assert.equal(head.name,'Discover');assert(head.area,'Bereich unter dem Modulnamen fehlt');assert(!head.strip&&!head.inTabs,'Reiter noch sichtbar: '+JSON.stringify(head));assert(head.grid,'Rasterknopf (Hauptmenü) fehlt');
  await page.locator('vu-navigation').locator('button.world').click();await page.waitForTimeout(500);
  const areas=await page.evaluate(()=>[...document.querySelector('vu-navigation').shadowRoot.querySelectorAll('.areas-list a')].map(a=>({label:a.querySelector('span').textContent.trim(),current:a.getAttribute('aria-current'),w:a.getBoundingClientRect().width,h:a.getBoundingClientRect().height})));
  assert.deepEqual(areas.map(a=>a.label),['Start','Swipen','Themen','Strategien','Suchen','Märkte','Watchlist','Alle Reihen'],'Bereiche: '+areas.map(a=>a.label).join(' | '));
  assert.equal(areas.filter(a=>a.current==='page').length,1,'Current route not identified');assert(areas.every(a=>a.w>=44&&a.h>=44),'Bereiche kleiner als 44px');
  await page.keyboard.press('Escape');await page.waitForTimeout(400);
  assert.equal(state.position,'fixed');const gap=state.height-state.box.bottom;assert(gap>=6&&gap<=24,'Product dock must float just above the viewport edge: '+gap);assert(state.labels.every(i=>i.width>=44&&i.height>=44),'Dock targets smaller than 44px');assert(state.paddingBottom>=0);
  if(width>=500)assert(state.box.width<=760,'Desktop dock must not stretch across the viewport: '+state.box.width);interactionEvidence.push({key,type:'responsive-navigation',...state});
 });
 if(engine==='chromium'&&width===390&&colorScheme==='light'){
  await check(key+' premium mobile material and diversity',()=>premiumMobileAudit(page,key));
  await check(key+' themes and strategies stay separate',async()=>{
    /* Redesign D02: Bereich-Filter, Bildkarten fuer die ersten Themen je Bereich, der Rest als Zeilen - alle 54 erreichbar. */
    await navigate(page,base+'/discover/#/welten',{waitUntil:'networkidle'});
    const themes=page.locator('.dv3-welten [data-theme]');
    assert(await themes.count()>=40,'All Themenwelten must be listed');
    assert.equal(await page.locator('.dv3-srow').count(),0,'Strategies must not appear in Welten');
    await screenshot(page,key+'-worlds');
    await page.locator('.dv3-chips button[data-g="e"]').click();
    const filtered=await page.locator('.dv3-welten [data-theme]').evaluateAll(nodes=>nodes.map(n=>n.dataset.group));
    assert(filtered.length>0&&filtered.every(g=>g==='e'),'Area filter must show only its themes: '+filtered.join(','));
    await screenshot(page,key+'-worlds-filter');
    /* D04: vier Gruppen, je Auswahl eine Zeile mit Trefferzahl. */
    await navigate(page,base+'/discover/#/strategien',{waitUntil:'networkidle'});
    const strategies=page.locator('.v2-main .dv3-srow');
    assert(await strategies.count()>=19,'Canonical Discover strategies must be listed');
    assert.equal(await page.locator('.dv3-sgroup').count(),4,'Strategies come in four groups');
    for(const rowId of ['sp500-staerkste','djia-staerkste','ndx-staerkste','qualitaet-zum-preis','qualitaet-wachstum'])assert.equal(await page.locator('.dv3-srow[data-row="'+rowId+'"]').count(),1,'Strategy missing: '+rowId);
    assert(/Treffer/.test(await strategies.first().innerText()),'Strategy row needs its match count');
    assert.equal(await page.locator('.dv3-welten').count(),0,'Themes must not appear in Strategien');
    assert.equal(await page.evaluate(()=>document.querySelector('vu-navigation').shadowRoot.querySelector('.world-area').textContent.trim()),'Strategien');
    const first=await strategies.first().boundingBox();assert(first&&first.width<=page.viewportSize().width,'Strategy row overflows mobile viewport');
    await screenshot(page,key+'-strategies');
    const href=await strategies.first().getAttribute('href');
    /* Konzept „Reihe für Reihe“ (n-row): #/strategien/<reihe> fuehrt auf die Seite der Reihe #/c/US_REAL/<reihe>. */
    await navigate(page,base+'/discover/'+href,{waitUntil:'networkidle'});
    await page.waitForURL(url=>/^#\/c\/US_REAL\/[a-z0-9-]+$/.test(new URL(url).hash));
    await page.locator('.dr-rowhero h1').waitFor({state:'visible'});
    {/* Im Dunkeln schwarz; im Hellen hell mit lesbarer Schrift (Owner 16.11.2026). Diese Pruefung laeuft nach „dark setting is explicit and persists“, also im Hellen. */
     const head=await page.locator('.dr-rowhero').evaluate(n=>({theme:document.documentElement.getAttribute('data-theme'),bg:getComputedStyle(n).backgroundColor,ink:getComputedStyle(n.querySelector('h1')).color,page:getComputedStyle(document.body).backgroundColor}));
     if(head.theme==='dark')assert.equal(head.bg,'rgb(0, 0, 0)','Row head is dark');
     else assert(meanLum(head.bg,head.page)>=230&&contrast(head.ink,head.bg,head.page)>=4.5,'Row head is light with readable title in light mode: '+JSON.stringify(head));}
    assert(await page.locator('.dr-rule .dr-rule__i').count()>=1,'Row page explains its rule');
    assert.equal(await page.locator('.dr-rowhero a[href^="#/swipen?reihe="]').count(),1,'Row swipe entry');
    /* App-Konzept 2 (Owner 16.11.2026): Ranglistenzeilen öffnen die Vorschau (data-vu-stock) und zielen auf /aktie/#/<T>. */
    const stock=page.locator('.dr-rks a.dr-rk[data-vu-stock]').first();await stock.waitFor({state:'visible'});
    assert.equal(await stock.getAttribute('href'),'/aktie/#/'+await stock.getAttribute('data-vu-stock'),'Row ranking targets the shared stock page');
    assert(await page.locator('.dr-rks .dr-rk').count()>=5,'Row ranking');
    await screenshot(page,key+'-strategy-stocks');
    /* n-row-swipe: Swipen nur mit den Aktien dieser Reihe, Fortschritt „1 von N“. */
    await navigate(page,base+'/discover/'+(await page.locator('.dr-rowhero a[href^="#/swipen?reihe="]').getAttribute('href')),{waitUntil:'networkidle'});
    await page.locator('.dr-rsw__card[data-symbol]').waitFor({state:'visible'});
    const pos=await page.locator('.dr-rsw__pos').innerText();assert(/^\d+ von \d+$/.test(pos),'Row swipe progress: '+pos);
    const firstSwipe=await page.locator('.dr-rsw__card').getAttribute('data-symbol');await page.locator('.dr-rsw__b[data-a="skip"]').click();
    await page.waitForFunction(s=>document.querySelector('.dr-rsw__card')?.dataset.symbol!==s,firstSwipe);
    await screenshot(page,key+'-row-swipe');
    /* n-all: alle Reihen nach Genre, mit Trefferzahl. */
    await navigate(page,base+'/discover/#/reihen',{waitUntil:'networkidle'});
    assert(await page.locator('.dr-all .dr-all__r').count()>=19,'All rows listed');
    assert.deepEqual((await page.locator('.dr-all__g h2').allTextContents()).slice(0,4),['Kursbewegung','Unternehmen','Indizes','Entdecken']);
    await screenshot(page,key+'-all-rows');
    /* Alte Sammlungsadresse leitet weiter (Thema bzw. Strategie). */
    await navigate(page,base+'/discover/#/c/US_REAL/thema-ki',{waitUntil:'networkidle'});
    await page.waitForURL(url=>new URL(url).hash==='#/thema/kuenstliche-intelligenz');
    await page.locator('.dv3-firms a[data-vu-stock][href^="/aktie/#/"]').first().waitFor({state:'visible'});
    await screenshot(page,key+'-theme');
    await navigate(page,base+'/discover/',{waitUntil:'domcontentloaded'});
    await page.locator('.v2-hero-track [data-symbol]').first().waitFor();
  });
  await check(key+' home freshness contract is visible',async()=>{/* Redesign D01: Schluss-Datum im Kopf statt Etikett je Karte. */await page.locator('.dv3-asof').waitFor();await page.waitForFunction(()=>/Schluss \S+ \d{2}\.\d{2}\./.test(document.querySelector('.dv3-asof')?.textContent||''),null,{timeout:10000});});
 }
 await check(key+' search opens traps focus and restores it',async()=>{const opener=page.locator('.v2-search-prompt:visible').first();await opener.click();const input=page.locator('input[type=search]').first();await input.waitFor({state:'visible'});await input.fill('AAPL');await page.waitForFunction(()=>Array.from(document.querySelectorAll('.dx-search .dx-result')).some(n=>/Apple|AAPL/.test(n.textContent)));for(let i=0;i<12;i++){await page.keyboard.press(i<6?'Tab':'Shift+Tab');assert(await page.locator('.dx-search').evaluate(n=>n.contains(document.activeElement)),'Focus escaped search');}await screenshot(page,key+'-search');if(width===390)await check(key+' search accessibility',()=>a11y(page,key+'-search'));await page.keyboard.press('Escape');await input.waitFor({state:'hidden'});assert(await opener.evaluate(n=>n===document.activeElement),'Search opener focus not restored');});
 await navigate(page,base+'/discover/#/s/US_REAL/AAPL',{waitUntil:'networkidle'});await page.waitForTimeout(1000);
 await check(key+' stock identity and chart',async()=>{assert(/Apple|AAPL/.test(await page.locator('main').innerText()));assert(await page.locator('main svg').count()>0,'No visual chart');});
 await check(key+' stock overflow',async()=>{const overflow=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth,culprits:Array.from(document.querySelectorAll('main *')).map(n=>({node:n.className||n.tagName,right:n.getBoundingClientRect().right,left:n.getBoundingClientRect().left})).filter(x=>x.right>innerWidth+1||x.left<-1).slice(0,20)}));assert(overflow.page<=overflow.viewport+1,'Stock page overflows: '+JSON.stringify(overflow));});
 await screenshot(page,key+'-stock');
 await check(key+' dominant consumer chart and semantic colour',async()=>{const evidence=await page.evaluate(()=>{const svg=document.querySelector('.dx-chapter--chart svg.dx-range-chart,.dx-chapter--chart svg.dx-micro--intraday'),chapter=document.querySelector('.dx-chapter--chart'),direction=svg&&svg.getAttribute('data-direction'),color=svg&&getComputedStyle(svg).color;return {svg:svg&&svg.getBoundingClientRect().toJSON(),chapter:chapter&&chapter.getBoundingClientRect().toJSON(),viewport:{width:innerWidth,height:innerHeight},direction,color};});assert(evidence.svg,'Stock page has no primary price chart');assert(evidence.svg.width>=Math.min(330,evidence.viewport.width*.84),'Primary chart is too narrow');if(width<500)assert(evidence.svg.height>=180,'Primary mobile chart is too small: '+evidence.svg.height);/* Redesign C06: die Linie traegt die Schriftfarbe (Schwarz hell, Weiss dunkel), nie Rot oder Gruen; die Richtung steht in data-direction und in der Kursbewegung. */assert(['up','down','flat'].includes(evidence.direction),'Chart without direction: '+evidence.direction);{const c=(evidence.color.match(/[\d.]+/g)||[]).map(Number);assert(Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))<=8,'Chart line is coloured instead of ink: '+evidence.color);}designEvidence.push({key,type:'stock-chart',...evidence});});
 await check(key+' chart price and source visible early',async()=>{const hero=page.locator('.dx-chart-hero').first();const bounds=await hero.boundingBox();assert(bounds,'Missing chart price hero');if(width<500)assert(bounds.y<=420,'Mobile chart price starts below 420px: '+bounds.y);const text=await hero.innerText();assert(/\d/.test(text)&&/Kurs|Schluss|Stand|Heute|Handelstag/i.test(text),'Missing source/session evidence: '+text);interactionEvidence.push({key,type:'chart-hero',bounds,text});});
 await check(key+' unavailable chart ranges disabled',async()=>{const wrong=await page.locator('.dx-tf button').evaluateAll(nodes=>nodes.filter(n=>n.getAttribute('aria-disabled')==='true'&&!n.disabled).map(n=>n.textContent));assert.deepEqual(wrong,[]);assert(await page.locator('.dx-tf button').count()>0);});
 await check(key+' chart range updates evidence',async()=>{const samples=[];for(const [label,range,word] of [['1M','1M','Monat'],['1J','1Y','Jahr']]){const button=page.locator('.dx-tf').getByRole('button',{name:label,exact:true});assert(await button.isEnabled(),'AAPL range unavailable: '+label);await button.click();await page.locator('.dx-range-chart-wrap[data-range="'+range+'"]').waitFor();assert.equal(await button.getAttribute('aria-pressed'),'true');/* Überblick (a-top, Kopf C04): der Kopf zeigt die Tagesbewegung; den Zeitraum nennen Datumsachse und der Kopf für Bildschirmleser. */const c04=await page.locator('.dx-chart-hero--c04').count();await page.waitForFunction(([w,c])=>(c?(document.querySelector('.dx-chart-hero-span')?.textContent||''):(document.querySelector('.dx-chart-hero')?.innerText||'')).includes(w),[word,c04],{timeout:5000}).catch(()=>{});const evidence=c04?(await page.locator('.dx-chart-hero-span').textContent())+' | '+(await page.locator('.dx-range-chart .dx-range-date').allTextContents()).join(' – '):await page.locator('.dx-chart-hero').innerText();assert(evidence.includes(word),'Range context missing: '+evidence);if(c04)assert((await page.locator('.dx-range-chart .dx-range-date').count())>=2,'C04 chart: start and end date');samples.push({label,evidence});}assert.notEqual(samples[0].evidence,samples[1].evidence,'Range data did not update');interactionEvidence.push({key,type:'chart-range',samples});});
 await check(key+' stock accessibility',()=>a11y(page,key+'-stock'));
 await check(key+' fundamental metric and year selection update visual evidence',async()=>{/* D09: die Kennzahlen-Reise steht unter „Alle Kennzahlen PRO“ (zugeklappt). */await page.evaluate(()=>{const j=document.querySelector('#journey'),d=j&&j.closest('details');if(d)d.open=true;});const journey=page.locator('#journey');await journey.scrollIntoViewIfNeeded();const tabs=journey.getByRole('tab');assert(await tabs.count()>=2,'AAPL needs multiple canonical metrics');const first=await journey.locator('.dx-journey-kopf').innerText();const svgBefore=await journey.locator('.dx-journey-bild').innerHTML();await tabs.nth(1).click();assert.equal(await tabs.nth(1).getAttribute('aria-selected'),'true');assert.equal(await tabs.nth(0).getAttribute('aria-selected'),'false');const second=await journey.locator('.dx-journey-kopf').innerText();assert(first!==second&&svgBefore!==await journey.locator('.dx-journey-bild').innerHTML(),'Fundamental visual did not change');const bars=journey.locator('.dx-journey-bar');assert(await bars.count()>=3,'Fundamental chart needs selectable fiscal years');assert.equal(await journey.locator('.dx-journey-wert').count(),0,'Loose values must not cover the chart');const target=bars.nth(1);const title=await target.locator('title').textContent();await target.click();assert.equal(await target.getAttribute('aria-pressed'),'true');assert(await target.evaluate(n=>n.classList.contains('is-selected')),'Selected fiscal year is not visually active');const active=await journey.locator('.dx-journey-nach').innerText();const match=title&&title.match(/^GJ\s+([^:]+):\s*(.+)$/);assert(match&&active.includes(match[1])&&active.includes(match[2]),'Selected fiscal year and value did not move to the chart header');interactionEvidence.push({key,type:'fundamental-metric-year',metric:await tabs.nth(1).innerText(),before:first,after:second,selected:title,active});await journey.evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));await screenshot(page,key+'-fundamentals');});
 await check(key+' valuation is a distinct canonical metric module',async()=>{if(await page.locator('.dv3-overview').count()){/* a-chapter: „Ist … teuer?“ ist Kapitel 5; es öffnet als Fenster (Owner 15.11.2026), der Inhalt steht unverändert darin. */await page.locator('.dv3-titel .dv3-ep[data-ch="teuer"]').click();await page.locator('#dv3-kapitel-fenster .vu-sheet-ui').waitFor();/* Redesign 2027 (D09): „Ist <Firma> teuer?“ mit KGV gegen den Markt und vier Kacheln; die vollständige Bewertung steht unter „Alle Kennzahlen“. */const v3=page.locator('.dv3-overview .dv2-stock-valuation');assert.equal(await v3.count(),1,'D09 valuation section missing');assert(/teuer\?$/.test((await v3.locator('h2').first().innerText()).trim()),'D09 valuation title');const tiles=await v3.locator('.dv2-valuation-components .vu-tile__label').allTextContents();for(const t of ['Börsenwert','Kurs-Umsatz (KUV)','Gewinnrendite','Free-Cashflow-Rendite'])assert(tiles.includes(t),'D09 tile missing: '+t+' in '+tiles.join(', '));await v3.evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));await screenshot(page,key+'-valuation');await page.keyboard.press('Escape');await page.locator('#dv3-kapitel-fenster').waitFor({state:'detached',timeout:5000}).catch(()=>page.evaluate(()=>{const f=document.getElementById('dv3-kapitel-fenster');if(f&&window.VUUI)window.VUUI.closeSheet(f);}));return;}const section=page.locator('.dv2-stock-valuation');assert.equal((await section.locator('h2').first().innerText()).toLocaleLowerCase('de-DE'),'bewertung');const block=section.locator('.dv2-valuation-components');assert(await block.count()===1,'Valuation building-block module missing');const labels=await block.locator('.dv2-valuation-card span').allTextContents();assert(labels.length>=7&&labels.includes('KGV')&&labels.includes('KUV')&&labels.includes('Gewinnrendite')&&labels.includes('KGV / Markt')&&labels.includes('Free-Cashflow-Rendite'),'Expected AAPL valuation components missing: '+labels.join(', '));await section.evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));await screenshot(page,key+'-valuation');});
 await check(key+' stock offers onward company exploration',async()=>{
  const v3=await page.locator('.dv3-overview').count();
  /* Konzept „Reihe für Reihe“ (a-full): die nächsten Aktien stehen als Poster in „Mehr wie …“. */const next=page.locator(v3?'.dv3-overview .dv3-next a.dr-poster__a[data-vu-stock]':'.dv2-stock-neighbors .dx-rail a[href^="#/s/"]').first();await next.scrollIntoViewIfNeeded();
  const href=await next.getAttribute('href');assert(href&&!href.endsWith('/AAPL'),'Next stock must differ from current stock');await screenshot(page,key+'-stock-onward');
  /* App-Konzept 2 (Prototyp: Poster öffnen das Fenster „stock“, „Ganz öffnen“ führt auf #v-aktie; Owner 16.11.2026: jeder Tipp auf eine Aktie):
     ein Tipp auf ein Aktien-Element mit data-vu-stock öffnet die Vorschau (assets/vu-stock-sheet.js), „Ganz öffnen“ die gemeinsame
     Aktienseite /aktie/#/<T>. Der Link selbst ist dieses Ziel (Strg/Cmd-Klick, ohne Vorschau). */
  const sym=await next.getAttribute('data-vu-stock');
  if(sym){assert.equal(href,'/aktie/#/'+sym,'Poster targets the shared stock page');await next.click();await page.locator('[data-vsk-ticker="'+sym+'"] .vu-sheet-ui').first().waitFor({timeout:15000});
   await page.locator('[data-vsk-ticker="'+sym+'"] [data-vsk-open]').first().click();
   await page.waitForURL(url=>url.pathname==='/aktie/'&&url.hash==='#/'+sym);await page.locator('h1').first().waitFor();
   /* 10.12.2026 (main 48419437441, 48449893711, PR #2803): die Aktienseite laedt nach dem h1 weiter (reel-content, discover-series-long);
      die naechste Pruefung navigierte mitten hinein, WebKit meldete die abgebrochenen Abrufe als Seitenfehler. Erst ruhig werden lassen. */
   await quiet();
   interactionEvidence.push({key,type:'stock-onward',from:'AAPL',to:href});return;}
  else await next.click();
  await page.waitForURL(url=>url.hash===href);await page.locator('.dx-chart-hero').first().waitFor();
  /* Klickentwurf 17.11.2026: die Aktienseite zeigt keine Reiterzeile (html[data-vu-tabs=inhalt]); zurück zum Entdecken über das Dock
     („Discover“) und den Zurück-Pfeil des Kopfs, nicht über Knöpfe am Seitenende. */
  if(v3)assert(await page.waitForFunction(()=>!!document.getElementById('vu-dock')&&document.documentElement.getAttribute('data-vu-tabs')==='inhalt'&&!!document.querySelector('.dv2-head .vu-shead-back'),null,{timeout:10000}).then(()=>true,()=>false),'Next stock has no return to discovery (dock, back arrow; no tab row)');
  else assert(await page.locator('.dv2-stock-next a[href^="#/einzeln/"]').first().waitFor({state:'attached',timeout:10000}).then(()=>true,()=>false),'Next stock has no return to discovery');interactionEvidence.push({key,type:'stock-onward',from:'AAPL',to:href});
 });
 if(width===390)await check(key+' stock title page: story, closed chapters, rows, onward only from a row',async()=>{
  /* Konzept „Reihe für Reihe“ (AX03/AX04): Story in drei Sätzen, 7 Kapitel zu, Reihen der Aktie, „Mehr wie …“; Leiste und Endkarte nur mit ?reihe=. */
  /* Owner 15.11.2026: Kapitel öffnen als Fenster von unten; nichts klappt auf, das Gerät merkt sich nichts mehr. */
  await navigate(page,base+'/discover/#/s/US_REAL/NVDA',{waitUntil:'networkidle'});await page.locator('.dv3-titel .dv3-ep').first().waitFor();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,50))));
  await quiet();
  await page.reload({waitUntil:'networkidle'});await page.locator('.dv3-titel .dv3-story').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.dv3-titel .dv3-ep').length===7);
  assert.equal(await page.locator('.dv3-story .dv3-story-r').count(),3,'Story in three sentences');
  const eps=page.locator('.dv3-titel .dv3-ep');assert.equal(await eps.count(),7,'Seven chapters');
  assert.equal(await page.locator('.dv3-titel details.dv3-ep, #dv3-kapitel-fenster').count(),0,'Chapters are buttons, no window open by default');
  assert.equal(await page.evaluate(()=>localStorage.getItem('vu-discover-chapters-v1')),null,'No remembered chapters any more');
  assert.equal(await page.locator('.dv3-titel').getByText(/Was dafür spricht|was dagegen|In einem Satz|Auf einen Blick|anderen Welten/).count(),0,'Old blocks are gone');
  assert(await page.locator('#dv3-reihen .dv3-rk2').count()>=1,'Rows of the stock');
  assert.equal(await page.locator('.dv3-rowctx, .dv3-endcard').count(),0,'No onward bar without origin');
  assert(/\$/.test(await page.locator('.dx-chart-hero-preis > b').first().innerText()),'Head price in dollars');
  /* Klickentwurf 17.11.2026: Kurs groß mit Tagespille, darunter „Schluss …“, darunter die Veränderung im Zeitraum, dann der Chart;
     unter den Zeitraum-Knöpfen Pillen (Euro, Hoch/Tief 12 Monate). Der Chart reicht auf dem Telefon bis an den Bildschirmrand;
     die Story sind Kacheln mit Grafik, ein Tipp öffnet das Kapitel als Fenster. */
  {const k=await page.evaluate(()=>{const q=s=>{const n=document.querySelector(s);return n?n.getBoundingClientRect().toJSON():null;};return {preis:q('.dx-chart-hero-preis > b'),pille:q('.dx-chart-hero-preis > span.num'),meta:q('.dx-chart-hero-meta'),zr:q('.dx-chart-hero-zr'),pills:document.querySelectorAll('.dx-chart-pills .dx-chart-pill').length,platz:!!document.querySelector('.dv3-titel .dv3-platz .vu-ring'),chart:q('.dx-chapter--chart svg.dx-range-chart'),w:innerWidth};});
   assert(k.meta.top>=k.preis.bottom-1&&k.meta.top>=k.pille.bottom-1&&k.zr&&k.zr.top>=k.meta.top-1&&k.chart.top>=k.zr.bottom-1,'Close label and period under the price, chart below: '+JSON.stringify(k));
   assert(k.pills>=2&&k.platz,'Pills under the periods and the placement ring: '+JSON.stringify(k));
   if(k.w<=760)assert(k.chart.left<=0.5&&k.chart.right>=k.w-0.5,'Stock chart reaches both screen edges: '+JSON.stringify(k.chart));
   assert.equal(await page.locator('.dv3-story .dv3-story-r :is(.dv3-sg--bars,.dv3-sg--range,.dv3-sg--pe)').count(),3,'Each story tile carries its graphic');
   const fenster=page.locator('#dv3-kapitel-fenster'),zu=async()=>{await page.keyboard.press('Escape');await page.waitForFunction(()=>{const f=document.getElementById('dv3-kapitel-fenster');return !f||f.hidden;});};
   await page.locator('.dv3-story .dv3-story-r[data-ch="geschaeft"]').click();await fenster.locator('.vu-sheet-ui').waitFor();
   assert.equal(await fenster.locator('.dv3-ep-body').getAttribute('data-ch'),'geschaeft','Story tile opens its chapter as a window');
   assert(await fenster.locator('.dv3-gesch-body .vu-bars, .dv3-gesch-body svg, .dv3-gesch-body .dv3-vonbis').count()>=1,'Business chart is drawn inside the window');
   await zu();}
  await eps.nth(2).click();await page.locator('#dv3-kapitel-fenster .vu-sheet-ui').waitFor();
  assert.equal((await page.locator('#dv3-kapitel-fenster h2').first().innerText()).trim(),(await eps.nth(2).locator('.dv3-ep-t b').innerText()).trim(),'Window title is the chapter title');
  assert.equal(await page.locator('#dv3-kapitel-fenster .dv3-ep-body').count(),1,'One chapter at a time');
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,400))));await screenshot(page,key+'-stock-chapter');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>{const f=document.getElementById('dv3-kapitel-fenster');return !f||f.hidden;});
  await navigate(page,base+'/discover/#/s/US_REAL/NVDA?reihe=langfristige-compounder',{waitUntil:'networkidle'});await page.locator('.dv3-titel').first().waitFor();await quiet();await page.reload({waitUntil:'networkidle'});
  await page.locator('.dv3-rowctx').waitFor();assert(/\d+ von \d/.test(await page.locator('.dv3-rowctx').innerText()),'Row position');
  await page.locator('.dv3-endcard').scrollIntoViewIfNeeded();await screenshot(page,key+'-stock-from-row');
  const nh=await page.locator('.dv3-endcard .dv3-endcard-a a').first().getAttribute('href');assert(/\?reihe=langfristige-compounder$/.test(nh),'Next keeps the row: '+nh);
 });
 if(engine==='chromium'&&width===390&&colorScheme==='light')await check(key+' CrowdStrike business copy and zero-line chart scale',async()=>{
  await navigate(page,base+'/discover/#/s/US_REAL/CRWD',{waitUntil:'networkidle'});/* a-chapter: Kapitel 2 „Was macht …?“ öffnet als Fenster, der Text steht unverändert darin. */await page.locator('.dv3-overview').waitFor({timeout:8000}).catch(()=>{});{const k=page.locator('.dv3-titel .dv3-ep[data-ch="firma"]');if(await k.count()){await k.click();await page.locator('#dv3-kapitel-fenster .vu-sheet-ui').waitFor();}}const bizSel=await page.locator('.dv3-overview [data-sec=firma]').waitFor({timeout:8000}).then(()=>'.dv3-overview [data-sec=firma]',()=>'.dv2-stock-business');await page.locator(bizSel).waitFor();
  const copy=await page.locator(bizSel+(bizSel==='.dv2-stock-business'?' .dx-chapter-lead':' .dv3-firma-t')).innerText();assert(/Cloud-Plattform/.test(copy)&&/Sicherheit/.test(copy),'CrowdStrike business description still empty: '+copy);
  const chart=page.locator('.dx-chapter--chart svg.dx-micro--intraday');if(await chart.count()){
   await page.waitForFunction(()=>document.querySelector('.dx-chapter--chart svg.dx-micro--intraday')?.dataset.v2PreviousCloseScale==='true');
   const scale=await chart.evaluate(svg=>{const base=svg.querySelector('.dx-art-base'),view=svg.viewBox.baseVal,basis=svg.__basis;return {mode:svg.dataset.v2PreviousCloseScale,baseY:Number(base?.getAttribute('y1')),top:basis.padTop,bottom:view.height-basis.padBottom,low:Math.min(...svg.__punkte.map(p=>p.close)),previousClose:basis.previousClose};});
   assert.equal(scale.mode,'true');assert(scale.low<scale.previousClose?scale.baseY>scale.top&&scale.baseY<scale.bottom:Math.abs(scale.baseY-scale.bottom)<1,'Previous close baseline must reflect the session range: '+JSON.stringify(scale));
  }
  await page.locator(bizSel).scrollIntoViewIfNeeded();await screenshot(page,key+'-crowdstrike-business');
 });
 /* Redesign D05: #/einzeln/<U> leitet auf #/swipen; eine Karte, drei Gesten (weiter, oeffnen, merken), Merken mit Rueckgaengig. */
 await page.evaluate(()=>{try{localStorage.setItem('vu-discover-swipe-intro-v1','1');}catch(e){}});
 await navigate(page,base+'/discover/#/einzeln/US_REAL',{waitUntil:'networkidle'});
 await check(key+' old feed address forwards to swipen',async()=>{await page.waitForURL(url=>new URL(url).hash==='#/swipen');});
 await check(key+' swipe card shows one stock with sentence and chart',async()=>{
  const card=page.locator('.dv3-card[data-symbol]');await card.waitFor();await waitCounter(page,1);
  assert.equal(await page.locator('.dv3-card[data-symbol]').count(),1,'Exactly one card at a time');
  await card.locator('.dv3-chart svg').waitFor({timeout:15000}).catch(()=>{});assert(await card.locator('.dv3-chart svg').count()===1,'Card chart missing');
  assert((await card.innerText()).length>=80,'Card text too short');
 });
 if(width<500)await check(key+' swipe buttons remain reachable above the dock',async()=>{
  const bounds=await page.evaluate(()=>{const b=document.querySelector('.dv3-swipe__btns').getBoundingClientRect(),root=document.getElementById('vu-dock').shadowRoot,dock=root.querySelector('nav').getBoundingClientRect(),uni=root.querySelector('button.menu').getBoundingClientRect(),card=document.querySelector('.dv3-swipe .dv3-card').getBoundingClientRect(),bar=document.querySelector('vu-navigation').shadowRoot.querySelector('header').getBoundingClientRect(),chart=document.querySelector('.dv3-swipe .dv3-card .dv3-chart svg').getBoundingClientRect();return {buttons:b.toJSON(),dock:dock.toJSON(),uniTop:uni.top,cardTop:card.top,cardBottom:card.bottom,barBottom:bar.bottom,chart:{top:chart.top,bottom:chart.bottom,width:chart.width,height:chart.height},scrollY};});
  /* Rahmen nach App-Konzept 2: Karte und Knoepfe stehen OHNE Scrollen der Seite zwischen dem Kopf (mit Reitern) und dem Dock samt Universe-Knopf.
     Der Chart der Karte bleibt ein Chart (mindestens 150 x 100 wie im Direktlink-Gate) und ist in der Karte ganz zu sehen; ist die Anzeige zu niedrig, rollt die Karte in sich. */
  assert(bounds.scrollY<=8&&bounds.cardTop>=bounds.barBottom-1&&bounds.buttons.bottom<=Math.min(bounds.dock.top,bounds.uniTop)+1,'Swipe card and buttons must fit between header and dock without scrolling: '+JSON.stringify({scrollY:bounds.scrollY,cardTop:bounds.cardTop,barBottom:bounds.barBottom,buttonsBottom:bounds.buttons.bottom,dockTop:bounds.dock.top,uniTop:bounds.uniTop}));
  assert(bounds.chart.width>=150&&bounds.chart.height>=100&&bounds.chart.top>=bounds.cardTop&&bounds.chart.bottom<=bounds.cardBottom+1,'Swipe chart must stay a real chart (>= 150x100) and be fully visible in the card: '+JSON.stringify({chart:bounds.chart,cardTop:bounds.cardTop,cardBottom:bounds.cardBottom}));
  await page.locator('.dv3-swipe__btns').scrollIntoViewIfNeeded();
  const after=await page.evaluate(()=>{const b=document.querySelector('.dv3-swipe__btns').getBoundingClientRect(),dock=document.getElementById('vu-dock').shadowRoot.querySelector('nav').getBoundingClientRect();return b.bottom<=dock.top+1;});
  assert(after,'Swipe buttons hidden behind the dock: '+JSON.stringify(bounds));interactionEvidence.push({key,type:'swipe-button-clearance',...bounds});
 });
 await check(key+' skip shows the next stock',async()=>{
  const before=await visibleFeedStock(page);await page.locator('.dv3-b--skip').click();await waitCounter(page,2);
  await page.waitForFunction(s=>document.querySelector('.dv3-card[data-symbol]')?.dataset.symbol!==s,before.symbol);
  const after=await visibleFeedStock(page);assert.notEqual(after.symbol,before.symbol);interactionEvidence.push({key,type:'swipe-skip',before,after});
 });
 await check(key+' keep saves to the watchlist and can be undone',async()=>{
  const card=await visibleFeedStock(page);await page.locator('.dv3-b--keep').click();
  await page.locator('.dv3-toast').waitFor({state:'visible'});await screenshot(page,key+'-swipe-kept');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('vu-discover-watchlist-v1')||'[]'));assert(saved.includes(card.symbol),'Kept stock not on watchlist');
  const undo=page.locator('.dv3-toast button');if(await undo.count()){await undo.click();await waitCounter(page,2);const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('vu-discover-watchlist-v1')||'[]'));assert(!after.includes(card.symbol),'Undo did not remove the stock');}
 });
 await check(key+' arrow key and collection filter',async()=>{
  await page.keyboard.press('ArrowLeft');await waitCounter(page,3);
  await page.locator('.dv3-swipe__bar .vu-chip[data-f="bekannt"]').click();await waitCounter(page,1);
  await page.locator('.dv3-swipe__bar .vu-chip[data-f="alle"]').click();await waitCounter(page,3);
 });
 await screenshot(page,key+'-feed');
 if(width===390)await check(key+' feed accessibility',()=>a11y(page,key+'-feed'));
 await check(key+' swipe session resumes',async()=>{
  const saved=await visibleFeedStock(page);
  await navigate(page,base+'/discover/#/',{waitUntil:'domcontentloaded'});await page.locator('.v2-hero-track [data-symbol]').first().waitFor();
  await navigate(page,base+'/discover/#/swipen',{waitUntil:'domcontentloaded'});await page.locator('.dv3-card[data-symbol]').waitFor();
  assert.equal((await visibleFeedStock(page)).symbol,saved.symbol,'Session must resume at the same canonical company');
  await page.locator('.v2-feed-resume').waitFor();await page.locator('.v2-feed-restart').click();await waitCounter(page,1);
 });
 if(engine==='chromium'&&width===390&&colorScheme==='dark')await check(key+' deep session resume loads a bounded canonical suffix',async()=>{
  const feed=await (await page.request.get(base+'/discover/data/feed/US_REAL.json')).json();const position=Math.min(120,feed.order.length-24);
  await page.evaluate(index=>window.VUDiscover.memory.setPosition('feed:US_REAL',index),position);
  const deep=await ctx.newPage(),requests=[];deep.on('pageerror',error=>errors.push({key:key+'-deep-resume',message:error.message}));deep.on('requestfailed',merkeAbbruch);deep.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/discover/data/stocks/US_REAL/'))requests.push(request.url());});
  try{await deep.goto(base+'/discover/#/swipen',{waitUntil:'networkidle'});await deep.locator('.v2-feed-resume').waitFor();await waitCounter(deep,position+1);
   assert.equal((await visibleFeedStock(deep)).symbol,feed.order[position].s);assert(requests.length<=4,'Deep resume fetched '+requests.length+' stock bundles');
   interactionEvidence.push({key,type:'deep-feed-resume',position,stockRequests:requests.length});await screenshot(deep,key+'-feed-deep-resume');}finally{await deep.close();}
 });
 if(engine==='chromium'&&width===390&&colorScheme==='dark')await check(key+' complete canonical home journey',async()=>{
  /* Konzept „Reihe für Reihe“ (n-home, n-genre): Billboard mit Sheet „Warum?“, Markt-Zeile, Top 10, Schienen, Strategien, Genre-Chips ohne Seitenwechsel, Swipen. */
  await navigate(page,base+'/discover/',{waitUntil:'domcontentloaded'});await page.locator('.v2-hero-track [data-symbol]').first().waitFor();
  assert(await page.locator('.v2-hero-track [data-symbol]').count()>=2,'Heute im Blick needs several stocks');
  {/* Die Aktie des Tages ist im Dunkeln schwarz und im Hellen weiss (Owner 16.11.2026: „wenn ich auf hell den Schalter umlege, dann muss natürlich
      auch alles hell sein“). Bei 390 px hat „dark setting is explicit and persists“ zuvor Hell gewaehlt; die Pruefung misst deshalb beide Modi
      ausdruecklich und stellt danach die vorherige Wahl wieder her. */
   const billboard=()=>page.locator('.dr-bb').first().evaluate(n=>{const id=n.querySelector('.dp-hero__id h2')||n;return {theme:document.documentElement.getAttribute('data-theme'),bg:getComputedStyle(n).backgroundColor,image:getComputedStyle(n).backgroundImage,ink:getComputedStyle(id).color};});
   const before=await page.evaluate(()=>document.documentElement.getAttribute('data-theme'));
   try{
    for(const mode of ['dark','light']){
     await page.evaluate(m=>window.VUDiscover.theme.set(m),mode);await page.waitForFunction(m=>document.documentElement.getAttribute('data-theme')===m,mode);
     const bb=await billboard();
     if(mode==='dark'){assert.equal(bb.bg,'rgb(0, 0, 0)','Billboard is black in dark mode');assert(contrast(bb.ink,bb.bg)>=4.5,'Billboard name readable in dark mode: '+JSON.stringify(bb));}
     else{assert(meanLum(bb.bg)>=230&&contrast(bb.ink,bb.bg)>=4.5,'Billboard is light with readable name in light mode: '+JSON.stringify(bb));}
    }
   }finally{await page.evaluate(m=>window.VUDiscover.theme.set(m),before==='light'?'light':'dark');await page.waitForFunction(m=>document.documentElement.getAttribute('data-theme')===m,before==='light'?'light':'dark');}}
  assert.equal(await page.locator('.dr-ms[href="#/maerkte"]').count(),1,'Market strip leads to Märkte');
  /* App-Konzept 2 (Prototyp „v-discover“, Owner 15.11.2026): die Aktie des Tages fuellt den ersten Bildschirm (520 px) bis an beide Raender; ihre
     Kurslinie laeuft gross hinter Kopf und Namen, unten stehen Etiketten, Name, Pille und die Knoepfe „Ansehen · Herz · ?“ ueber dem Dock;
     direkt darunter die Reiter im Inhalt. „Wie steht die Börse?“ zeigt die Stufe als Skala. */
  {await page.evaluate(()=>scrollTo(0,0));await page.locator('.dr-bb__chart svg').first().waitFor();await page.locator('.dr-ms__scale i.on').waitFor();
   const bb=await page.evaluate(()=>{const b=document.querySelector('.dr-bb'),r=b.getBoundingClientRect(),s=b.querySelector('.dr-bb__slide'),box=n=>s.querySelector(n).getBoundingClientRect(),dock=document.getElementById('vu-dock').getBoundingClientRect();
    return {left:r.left,right:innerWidth-r.right,height:r.height,chart:box('.dr-bb__chart').toJSON(),id:box('.dr-bb__id').toJSON(),act:box('.dr-bb__act').toJSON(),dockTop:dock.top,bottom:r.bottom,scale:document.querySelectorAll('.dr-ms__scale i').length};});
   if(width<500)assert(bb.left<=0.5&&bb.right<=0.5,'Billboard reaches both screen edges: '+JSON.stringify(bb));
   assert(bb.height>=(width<720?400:500),'Billboard fills the first screen (520 px, am Handy 420 px seit 27.12.2026): '+bb.height);
   assert(bb.chart.width>=Math.min(width,640)-1&&bb.chart.height>=(width<720?150:200)&&bb.chart.top<bb.id.top,'Billboard chart is full width, large and runs behind the name: '+JSON.stringify(bb.chart));
   assert(bb.act.bottom<=bb.dockTop,'Billboard actions sit above the dock in the first screen: '+bb.act.bottom+' > '+bb.dockTop);

   assert(bb.scale>=4,'Market level is drawn as a scale');}
  await page.locator('.dr-sec--top10 .dr-t10').first().waitFor();assert(await page.locator('.dr-sec--top10 .dr-t10').count()>=5,'Top 10 heute');
  await page.locator('.dr-bb__q').first().click();await page.locator('#dv3-sheet:not([hidden])').waitFor();await screenshot(page,key+'-why-sheet');await page.keyboard.press('Escape');
  await page.locator('.dr-sec--strat').scrollIntoViewIfNeeded();assert(await page.locator('.dr-sec--strat .dr-sk').count()>=3,'Strategy cards');
  await page.locator('.dr-sec[data-row="bekannte-namen"]').scrollIntoViewIfNeeded();await page.locator('.dr-sec[data-row="bekannte-namen"] .dr-poster').first().waitFor({timeout:15000});
  assert.equal(await page.locator('.dv3-swipecard[href="#/swipen"]').count(),1,'Swipe teaser');
  /* n-preview: Halten oder Rechtsklick auf ein Poster zeigt die Vorschau mit den Reihen der Aktie, ohne die Seite zu verlassen. */
  /* Reihen fuellen sich erst nahe am Bild (whenNear); seit dem „Reel des Tages“ (07.12.2026) liegt die Reihe tiefer: erst den Abschnitt holen. */
  await page.locator('.dr-sec[data-row="new-52-week-highs"]').scrollIntoViewIfNeeded();
  const pvPoster=page.locator('.dr-sec[data-row="new-52-week-highs"] .dr-poster').first();await pvPoster.waitFor({timeout:15000});await pvPoster.scrollIntoViewIfNeeded();await pvPoster.waitFor();
  const pvUrl=page.url();await pvPoster.click({button:'right'});await page.locator('.dr-pvsheet:not([hidden])').waitFor();
  await page.waitForFunction(()=>/^Steht heute in \d+ Reihen?$|keiner/.test(document.querySelector('.dr-pv__in')?.textContent||''));
  assert.equal(page.url(),pvUrl,'Preview keeps the page');await screenshot(page,key+'-preview');await page.keyboard.press('Escape');
  assert.equal(await page.locator('.dr-allrows[href="#/reihen"]').count(),1,'All rows entry on the home page');
  /* K1 „Weiterschauen“: eine angesehene Aktie steht danach unter „Zuletzt angesehen“ (nur auf dem Gerät). */
  const seen=await page.locator('.dr-sec--top10 .dr-poster').first().getAttribute('data-symbol');
  await navigate(page,base+'/discover/#/s/US_REAL/'+seen,{waitUntil:'networkidle'});await page.locator('h1').first().waitFor();
  await navigate(page,base+'/discover/',{waitUntil:'domcontentloaded'});await page.locator('.v2-hero-track [data-symbol]').first().waitFor();
  const recent=page.locator('.dr-sec--recent');await recent.scrollIntoViewIfNeeded();
  assert.equal(await recent.locator('.dr-cw[data-symbol="'+seen+'"]').count(),1,'Recently viewed stock on the home page: '+seen);
  await screenshot(page,key+'-recent');
  for(const sel of ['.dr-bb','.dr-sec--themes','.dr-sec[data-row="new-52-week-highs"]','.dr-sec[data-row="bekannte-namen"]']){await page.locator(sel).first().scrollIntoViewIfNeeded();await screenshot(page,key+'-world'+sel.replace(/[^a-z0-9]+/g,'-'));}
  const before=page.url();/* App-Konzept 2: die Genres stehen ohne Genre im Block „Alle N Reihen“, ueber einer Genre-Ansicht im Kopf. */await page.locator('.dp-rows .dr-genres button[data-genre="unternehmen"]').click();
  await page.locator('.dr-sec[data-row="umsatz-waechst-stark"]').waitFor();assert.equal(await page.locator('.dr-bb').count(),0,'Genre view without billboard');
  assert.equal(await page.locator('.dv3-intro .dr-genres button[data-genre="unternehmen"]').getAttribute('aria-pressed'),'true');
  assert(/genre=unternehmen/.test(page.url())&&page.url().split('#')[0]===before.split('#')[0],'Genre filter keeps the page: '+page.url());
  await screenshot(page,key+'-genre-unternehmen');
  await page.locator('.dv3-intro .dr-genres button[data-genre="alle"]').click();await page.locator('.v2-hero-track [data-symbol]').first().waitFor();
 });
 await check(key+' no local HTTP errors',async()=>assert.deepEqual(bad,[]));
 await ctx.close();
}
// Direktlinks auf Routen mit nachgeladenen Skriptgruppen: jeder frische Aufruf muss zeichnen (kein "Gerade nicht erreichbar", keine Seitenfehler).
// WebKit zeigte hier einmal ein Zufallsrennen zwischen Parser und Start; deshalb dort 25 frische Aufrufe je Link.
await check('direct links to lazy-loaded routes render on every fresh load',async()=>{
 // Seit der Verschaerfung zaehlt nur eine Route als gerendert, die ihre Inhaltsmerkmale SICHTBAR zeigt (direct-link-lib.mjs):
 // erwarteter h1, Kursblock, gezeichneter Chart, Mindesttext, keine Ladeanzeige. Die Seite durch die Zugangsmaske und
 // unter langsamer Verbindung prueft browser-qa-direct.mjs.
 const loads=engine==='webkit'?25:4,device=engine==='webkit'?playwright.devices['iPhone 13']:{viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 const {defaultBrowserType,...options}=device,failures=[];
 for(const key of ['daten','maerkte','nvda','einzeln']){ // Europa: /discover/#/s/EUROPE/<id> leitet auf /aktie/ um (Owner 21.12.2026), Pruefung unten
  for(let i=0;i<loads;i++){
   const context=await browser.newContext(options),page=await context.newPage(),pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
   try{
    await navigate(page,base+SPECS[key].path,{waitUntil:'load'});
    const rendered=await waitRendered(page,key,{timeout:30000});
    // Bekannter, unveraenderter Datenfehler (known-defects.json): sichtbar gemeldet, aber nur bei exakter Signatur kein Abbruch.
    if((!rendered.ok||pageErrors.length)&&!known.absorb(key,rendered.problems,pageErrors))failures.push(key+' #'+i+': '+rendered.problems.slice(0,3).join('; ')+' '+pageErrors.slice(0,1).join());
   }catch(e){failures.push(key+' #'+i+': '+e.message.split('\n')[0]);}
   await context.close();
  }
 }
 assert.deepEqual(failures,[]);
});
await check('Europa-Direktlink der alten Discover-Adresse fuehrt auf die eine Aktienseite /aktie/ (Owner 21.12.2026)',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 try{/* page.goto statt navigate(): die Seite leitet sofort weiter, ein evaluate danach liefe in den abgeloesten Kontext (WebKit) */await page.goto(base+SPECS.rheinmetall.path,{waitUntil:'commit'}).catch(e=>{if(!/interrupted|aborted|cancel/i.test(String(e&&e.message)))throw e;});await page.waitForURL(u=>new URL(u).pathname==='/aktie/',{timeout:15000});assert.match(page.url(),/\/aktie\/#\/ref_RHM_DE_XETR|\/aktie\/#\/RHM\.DE/);}
 finally{await context.close();}
});
await check('no uncaught page errors',async()=>assert.deepEqual(errors.filter(e=>!(engine==='webkit'&&istAbbruchMeldung(e.message,abgebrochen))),[]));
}catch(e){checks.push({name:'browser suite completion',pass:false,error:e.stack||e.message});}finally{await browser.close();}
const report={status:checks.every(x=>x.pass)?'PASS':'FAIL',checks,errors,shots,performance,designEvidence,limitations:['Five-second check is an automated content heuristic, not an independent human usability test.','Premium feel still requires the documented screenshot critique; material and composition checks only provide objective evidence.','A closed-market run cannot prove receipt of a new regular-session realtime tick.','Automated structural checks are not a WCAG certification.','Local resource measurements are not a production latency SLA.']};
report.engine=engine;report.knownDefects=known.summary();known.report('browser-qa '+engine);report.firstScreenEvidence=firstScreenEvidence;report.interactionEvidence=interactionEvidence;report.screenshotEvidence=screenshotEvidence;
await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,totalChecks:checks.length,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass),screenshots:shots.length,firstScreenMilliseconds:firstScreenEvidence.map(e=>({key:e.key,milliseconds:e.milliseconds})),totalCheckMilliseconds:checks.reduce((n,c)=>n+(c.milliseconds||0),0)},null,2));if(report.status!=='PASS')process.exitCode=1;
await writeFile(out+'/accessibility.json',JSON.stringify(accessibility,null,2));
