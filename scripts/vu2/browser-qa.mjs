// Explicitly requested static-repository QA. No deployment or provider calls.
//
// NEU AUSGERICHTET AM 30.09.2026 AUF DAS NEUE QUANT-FRONTEND.
//
// Die Oberflaeche ist die Hash-App unter /quant/ (quant/index.html +
// quant/app/*.js; im Release ein Bundle quant/release-bundle.js). Diese QA
// laeuft wie vorher im gebauten Release-Verzeichnis (cwd) und prueft bei
// 1440 und 390 px jede Route: genau eine Ueberschrift, kein Ueberlauf,
// automatisierte WCAG-2.1-A/AA-Pruefung (axe) mit NULL Verstoessen,
// Ressourcenbudgets, die fuenf Quant-Bereiche und kein fremdes Produkt, die
// Tastaturwege (Sprunglink, Suchdialog, Fokusfalle, Fokus-Rueckgabe) und
// die Ausfall- und Wiederherstellungsbilder. Dazu die Tablet-Pruefung bei
// 768 px: unter 1000 px traegt die untere Leiste die fuenf Bereiche, die
// Kopfnavigation ist ausgeblendet.
import {assessResourceBudget} from './resource-budget.mjs';
import {judgeNowBlock} from './qa-now-block.mjs';
import {createServer} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const axePath=require.resolve('axe-core/axe.min.js');
const root=resolve(process.cwd()),out=resolve(process.env.VU_QA_OUTPUT||'../vu2-evidence/experience');
await mkdir(out,{recursive:true});
// Erwartungen werden aus den ausgelieferten Artefakten GELESEN, nicht
// abgeschrieben: die Reihenfolge der sieben Faktoren aus der Engine, die
// Strategien aus der Methodik, der Name aus dem Verzeichnis. Eine
// abgeschriebene Zeichenkette ist die Falle, in die diese QA am 28.09.2026
// dreimal gelaufen ist.
const factorEvidence=require(resolve(root,'quant/engines/factor-evidence.js'));
if(factorEvidence.FACTOR_ORDER.length!==7)throw Error('der Faktorkanon hat nicht sieben Faktoren');
const profiles=JSON.parse(await readFile(resolve(root,'quant/methodology/strategy-profiles-v1.json'),'utf8')).profiles;
/* Ein Faktor ohne einen Wert im Produktuniversum (Abdeckung 0 im Screening, bandSemantics.universe) ruht und mit ihm der Anlagestil, der ihn
   braucht (Owner-Entscheidung 13.11.2026, heute Analysten). Die Erwartung der QA folgt denselben Daten wie die Oberflaeche. */
const GESCHLOSSEN=Object.entries(JSON.parse(gunzipSync(await readFile(resolve(root,'quant/data/product/factor-evidence-v1/screening.json.gz'))).toString('utf8')).bandSemantics?.universe||{}).filter(([,n])=>n===0).map(([k])=>k);
const STYLE_NEEDS={'earnings-revision-leader':['revisions']};
const sichtbar=profiles.filter(p=>!(STYLE_NEEDS[p.profileId]||[]).some(f=>GESCHLOSSEN.includes(f)));
const universeIndex=JSON.parse(gunzipSync(await readFile(resolve(root,'quant/data/product/universe-list-v1.json.gz'))).toString('utf8'));
/* Pruefziele nach EIGENSCHAFT statt nach festem Kuerzel (Owner-Freigabe 23.11.2026, Steuerung): aus dem ausgelieferten Verzeichnis-Shard AA.
   Der belegte ETF und der datenarme Titel fielen je einmal aus dem Produkt (AAAP, AAAC, APGE), die QA wurde rot, ohne dass die Seite falsch war.
   ETF: belegte Nicht-Aktie (CONFIRMED_NON_EQUITY:ETF). Datenarm: Produkttitel, fuer den das Musterartefakt zu wenig Wochenhistorie meldet. */
const aaDir=JSON.parse(await readFile(resolve(root,'quant/data/universe/instruments/AA.json'),'utf8')).instruments||[];
const aaMuster=JSON.parse(gunzipSync(await readFile(resolve(root,'quant/data/product/pattern-match-v1/AA.json.gz'))).toString('utf8'));
const ETF_TICKER=aaDir.find(i=>i.productEligibility==='EXCLUDED'&&i.productEligibilityReason==='CONFIRMED_NON_EQUITY:ETF')?.symbol;
const DATENARM_TICKER=aaDir.find(i=>i.productEligibility==='ELIGIBLE'&&aaMuster.unavailable?.[i.symbol]?.reason==='INSUFFICIENT_WEEKLY_HISTORY')?.symbol;
if(!ETF_TICKER||!DATENARM_TICKER)throw Error('Auswahl nach Eigenschaft ohne Treffer: ETF '+ETF_TICKER+', datenarmer Titel '+DATENARM_TICKER+' - Verzeichnis-Shard AA oder Musterartefakt pruefen');
const nvdaName=(universeIndex.entries||[]).find(e=>e.s==='NVDA')?.n;
if(!nvdaName)throw Error('das Verzeichnis nennt keinen Namen fuer NVDA');
// Perspektive Chart: der Prueftitel kommt aus den ausgelieferten Chartbild-Daten. Die Historie gegen den Zufall
// steht nur bei confidence.empirical OK (page-chartbild.js); ein Datenlauf kann NVDA auf INSUFFICIENT_SAMPLE setzen.
// NVDA bleibt erste Wahl, sonst AAPL/MSFT, sonst der erste Titel mit belastbarer Historie.
const chartTicker=await (async()=>{
 const {readdir}=await import('node:fs/promises');const dir=resolve(root,'quant/data/technical-intelligence/v3/shards');const ok=new Set();
 for(const f of (await readdir(dir)).filter(x=>x.endsWith('.json.gz')).sort()){
  const j=JSON.parse(gunzipSync(await readFile(resolve(dir,f))).toString('utf8'));
  for(const a of (Array.isArray(j.instruments)?j.instruments:Object.values(j.instruments||{}))){
   const ev=a&&a.confidence&&a.confidence.empirical;
   if(ev&&ev.status==='OK'&&typeof ev.t1HitRate==='number'&&typeof ev.baselineRate==='number')ok.add(a.ticker||a.symbol);
  }
 }
 const t=['NVDA','AAPL','MSFT'].find(x=>ok.has(x))||[...ok].sort()[0];
 if(!t)throw Error('kein Titel mit belastbarer Chartbild-Historie (confidence.empirical OK)');
 return t;
})();
// Der Aktienkopf zeigt den Anzeigenamen des Security-Masters, wo der ausgelieferte
// Verfuegbarkeits-Ausschnitt ihn traegt (assets/stock-navigator.js#head/shardName,
// VU3: ein Name je Aktie in allen Welten - im Release "NVIDIA"), sonst den Namen des
// Verzeichnisses. Erwartet wird, was dieselbe Quelle liefert; gelesen, nicht abgeschrieben.
const StockContext=require(resolve(root,'core/stock-context.js'));
const nvdaShard=await readFile(resolve(root,'.'+StockContext.availabilityUrl(StockContext.fromUs('NVDA'))),'utf8').then(JSON.parse).catch(()=>null);
const nvdaHeadName=typeof nvdaShard?.names?.NVDA==='string'?nvdaShard.names.NVDA:nvdaName;
const nvdaEod=(universeIndex.entries||[]).find(e=>e.s==='NVDA');
// Explicit stale-data scenario, retaining actual source files and all freshness assertions.
const staleClock=new Date(Date.parse(nvdaEod.d+'T22:00:00Z')+7*86400000);
await writeFile(out+'/observation-context.json',JSON.stringify({sourceAsOf:nvdaEod.d,browserClock:staleClock.toISOString(),scenario:'STALE_EOD',syntheticMarketData:false}));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{try{let pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(pathname.split('/').some(s=>s.startsWith('.')))throw Error('private');if(pathname.endsWith('/'))pathname+='index.html';const file=resolve(root,'.'+pathname);if(!file.startsWith(root+sep))throw Error('path');res.setHeader('Content-Type',file.endsWith('.gz')?'application/octet-stream':(mime[extname(file)]||'application/octet-stream'));res.end(await readFile(file));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
/* Lokal liegt Chromium an einem festen Pfad, auf dem Runner sucht
   Playwright selbst - dieselbe Regel wie im Produktions-Smoke. */
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const origin='http://127.0.0.1:'+server.address().port;const checks=[],performanceSamples=[],accessibility=[],resourceBudgets=[],findings=[];
const Q=origin+'/quant/';
/* Jede Route, die die App kennt - mit dem Budget-Schluessel, wo eines gilt.
   Alle zehn Methodik-Themen und alle Strategien stehen mit drin: eine
   Unterseite ohne axe-Lauf ist eine ungepruefte Unterseite. */
const ROUTES=[
 ['home','#/','home'],
 ['radar','#/meldungen'],
 ['screener','#/screener','screener'],
 ['screener-hoch','#/screener?frage=hoch'],
 ['screener-setups','#/screener?frage=setups'],
 ['screener-profi','#/screener/profi','screenerPro'],
 ['strategien','#/stile'],
 ...sichtbar.map(p=>['strategie-'+p.profileId,'#/stile/'+p.profileId]),
 ['aktien','#/aktien'],
 ['aktie-nvda','#/aktie/NVDA','stock'],
 ['aktie-jpm','#/aktie/JPM'],
 ['aktie-edva','#/aktie/'+DATENARM_TICKER],
 ['aktie-aaac','#/aktie/'+ETF_TICKER],
 ['aktie-all-p-b','#/aktie/ALL-P-B'],
 ['aktie-unbekannt','#/aktie/ZZZZZ'],
 /* Seit Technical Intelligence v3 zeigen die alten Technik-Routen das Chartbild (Lesezeichen bleiben gueltig). */
 ['technik','#/aktie/NVDA/technik'],
 ['elliott','#/aktie/NVDA/technik?elliott=1'],
 /* Native Elliott-Route: dieselbe Seite, ohne /quant/ in der Adresse. */
 ['elliott-nativ','/elliott/#/NVDA?ansicht=profi'],
 ['chartbild','#/aktie/NVDA/chartbild'],
 ['chart','#/aktie/'+chartTicker+'/chart'],
 ['chartlagen','#/chartlagen'],
 ['zahlen','#/aktie/NVDA/zahlen'],
 ['vergleich','#/vergleich/NVDA,MSFT'],
 ['methodik','#/methodik'],
 ...['daten','faktoren','gewichtung','branchen','setups','strategien','chartbild','historie','grenzen','versionen'].map(t=>['methodik-'+t,'#/methodik/'+t]),
 ['nicht-gefunden','#/gibtsnicht']
];
/* UI-Vereinheitlichung 10/2026: die gemeinsame Produkt-Leiste der Shell.
   Der erste Eintrag ist der Produktname; "Screener" heisst fuer
   Screenreader "Quant Screener". Methodik ist sekundaer (Hero, Fuss). */
/* Konzept Quant 2026-11, Entscheidung 3: Quant · Screener · Anlagestile · Aktien. Rahmen nach App-Konzept 2 (11/2026): die Bereiche
   stehen als Reiter unter dem Kopf, danach die uebrigen Eintraege der Menueliste „In Quant“; das Dock ist auf jeder Seite dasselbe. */
<<<<<<< HEAD
const SOLL_BEREICHE=['Quant','Screener','Anlagestile','Aktien','Strategie-Labor','Meldungen','Rangliste','Forschung','Methodik','Technische Lagen','Fundamentaldaten'];
const SOLL_DOCK=['Home','Discover','News'];
=======
const SOLL_BEREICHE=['Quant','Screener','Anlagestile','Aktien','Meldungen','Rangliste','Forschung','Methodik','Technische Lagen','Fundamentaldaten'];
const SOLL_DOCK=['Home','Aktien','Discover','News'];
>>>>>>> origin/main
async function bereit(page,view){
 await page.waitForFunction(v=>{const m=document.querySelector('main#qx-main');return !!m&&m.dataset.ready==='true'&&m.getAttribute('aria-busy')==='false'&&(!v||m.dataset.view===v)&&!m.querySelector('.qx-loading');},view||null,{timeout:45000});
 await page.waitForFunction(()=>{const c=document.querySelector('section.qc-chart');return !c||!!c.dataset.range||!/Chart wird geladen/.test(c.textContent);},null,{timeout:10000}).catch(()=>{});
 await page.waitForTimeout(150);
}
/* Mauszeiger vor jedem Aufruf in die Ecke: Quant laedt beim Ueberfahren eines Aktienlinks die Aktie vorab (app.js intent, gewollt).
   Ein Zeiger, der von der vorigen Seite liegen bleibt, erzeugte bei 1440 px im Profi-Screener einen Kurshistorien-Abruf
   (Befund 11.11. und 13.11., ref_KNSL) - gemessen werden soll das Laden der Seite, nicht eine simulierte Nutzerabsicht. */
async function frisch(page,hash,view){await page.mouse.move(0,0).catch(()=>{});await page.goto('about:blank');await page.goto(hash.startsWith('/')?origin+hash:Q+hash);await bereit(page,view);}
/* ALLE AUFKLAPPER OEFFNEN - UND ZWAR WIRKLICH ALLE. Ein geoeffneter
   Aufklapper legt verschachtelte nach; deshalb nach jedem Oeffnen neu
   suchen, mit einer Schranke gegen eine Endlosschleife. */
async function alleAufklappen(page,wurzel){
 for(let runde=0;runde<200;runde++){
  const n=await page.evaluate(w=>{const d=document.querySelector((w||'#qx-main')+' details:not([open])');if(!d)return 0;d.open=true;return 1;},wurzel||null);
  if(!n)return;
  await page.waitForTimeout(20);
 }
}
async function auditAccessibility(page,view,width){
 await page.addScriptTag({path:axePath});
 const result=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));
 accessibility.push({view,width,engine:result.testEngine,violations:result.violations,incomplete:result.incomplete,passedRules:result.passes.length});
 await writeFile(out+'/accessibility.json',JSON.stringify({scope:'Automated WCAG 2.1 A/AA checks; not a manual accessibility certification',results:accessibility},null,2));
}
/* Ein Befund bricht den Lauf NICHT ab: er wird gesammelt, und am Ende
   faellt die QA, wenn es einen gibt. So zeigt ein Lauf ALLE Befunde statt
   nur den ersten - der alte Lauf brach beim ersten `throw` ab und
   versteckte damit alles dahinter. */
function befund(view,width,text){findings.push({view,width,finding:text});console.log('BEFUND '+view+'@'+width+': '+text);}
async function versuch(view,width,fn){try{await fn();}catch(e){befund(view,width,'ABBRUCH: '+String(e.message||e).split('\n')[0].slice(0,220));}}

try{for(const width of [1440,390]){const page=await browser.newPage({viewport:{width,height:1000},deviceScaleFactor:1});await page.addInitScript(time=>{const NativeDate=Date,fixed=NativeDate.parse(time);globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};},staleClock.toISOString());
 const errors=[];let fremd=false;
 /* Absichtlich abgebrochene Anfragen (Ausfallbilder) erzeugen je eine
    Konsolenzeile "net::ERR_FAILED". Sie werden gezaehlt und genau so oft
    uebergangen - jede weitere Zeile bleibt ein Befund. Vorher verdeckte
    ein zufaellig fehlschlagender Fremdabruf (Webfont) diese Zeilen lokal,
    und in CI, wo er gelingt, wurden sie zum Befund. */
 let absichtlich=0;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(!r.url().startsWith(origin))fremd=true;});
 page.on('console',m=>{const t=m.text();if(m.type()!=='error'||t.includes('404')||t.includes('favicon'))return;if(absichtlich>0&&/^Failed to load resource: net::ERR_FAILED/.test(t)){absichtlich--;return;}if(fremd&&/^Failed to load resource: net::ERR_/.test(t))return;errors.push('console: '+t.split('\n')[0]);});
 /* Ein Rahmen fuer alle Produkte: das schwebende Dock der
    gemeinsamen Shell (#vu-dock, Shadow DOM; Playwright-Locator durchdringen
    ihn), bei jeder Breite unten, und die Reiterzeile des Produkts unter dem Kopf (vu-navigation, nav.tabs). */
 const dock='#vu-dock nav',leiste='vu-navigation nav.tabs';
 for(const [view,hash,budgetKey] of ROUTES){await versuch(view,width,async()=>{
  const started=performance.now();await frisch(page,hash);
  const resources=await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>({path:new URL(r.name).pathname,bytes:r.decodedBodySize,durationMs:Math.round(r.duration)})));performanceSamples.push({view,width,renderMs:Math.round(performance.now()-started),decodedBytes:resources.reduce((sum,r)=>sum+r.bytes,0),requests:resources.length});
  if(budgetKey){const budget=assessResourceBudget(budgetKey,resources);if(budget){resourceBudgets.push({...budget,route:hash,width});
   /* Bei einer Verletzung die groessten Posten ausgeben - sonst ist ein
      roter Budget-Lauf in CI nicht ohne das Artefakt zu deuten. */
   if(!budget.pass)console.log('BUDGET '+view+'@'+width+': '+resources.slice().sort((a,b)=>b.bytes-a.bytes).slice(0,15).map(r=>r.bytes+' '+r.path).join(' | '));}}
  if(view==='home'&&resources.some(r=>r.path.includes('/daily/ref_')||r.path.includes('/fixtures/')))befund(view,width,'Home loads raw history or fixtures');
  const h1=await page.locator('h1').count();
  if(h1!==1)befund(view,width,'H1='+h1);
  /* KEINE SEITE WIEDERHOLT DEN ANSPRUCH AUS DER KOPFZEILE ALS UEBERSCHRIFT.
     Zweimal gefunden (Screener "Chancen finden.", Strategien "Strategien
     verstehen."): dieselben Woerter zweimal, rund 90 px auseinander. Der
     Anspruch steht in der Kopfzeile (Discovers .v2-bar-caption). */
  /* Konzept-Design: die Kopfzeile traegt keinen Anspruch mehr. Ohne
     Element nicht 30 s auf textContent warten - gezaehlt wird zuerst. */
  const anspruchNode=page.locator('.qx-bar .v2-bar-caption').first();
  const anspruch=(await anspruchNode.count()?(await anspruchNode.textContent().catch(()=>''))||'':'').trim();
  const ueberschrift=(await page.locator('main h1').first().innerText().catch(()=>'')).trim();
  const norm=t=>t.toLowerCase().replace(/[.!?–-]+/g,' ').replace(/\s+/g,' ').trim();
  if(anspruch&&ueberschrift&&norm(anspruch)===norm(ueberschrift))befund(view,width,'"'+ueberschrift+'" steht zweimal: als Anspruch in der Kopfzeile und als Ueberschrift');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))befund(view,width,'page overflow');
  /* App-Konzept 2 (Owner-Freigabe 14.11.2026): am Seitenende fuehrt die „Weiter“-Karte zum naechsten Ort (quant/app/ui.js, NEXT).
     Sie steht zwischen Inhalt und Fuss, genau einmal, und nennt das hinterlegte Ziel. */
  {const soll={home:'/supertrader/',radar:'#/forschung',strategien:'#/aktien',aktien:'#/meldungen',methodik:'#/screener',screener:'#/stile',vergleich:'#/screener','aktie-nvda':'#/vergleich/NVDA',chartlagen:'#/meldungen?filter=setups'}[view];
   if(soll){const karten=page.locator('#qx-app > nav.qk2-next a.vu-next, #qx-app main > nav.qk2-next a.vu-next');const ziel=await karten.count()===1?await karten.getAttribute('href'):null;if(ziel!==soll)befund(view,width,'Weiter-Karte fehlt oder fuehrt nach '+ziel);}
   else if(view==='nicht-gefunden'&&await page.locator('nav.qk2-next').count())befund(view,width,'Weiter-Karte auf der Fehlerseite');}
  /* DIE BEREICHE, UND KEIN FREMDES PRODUKT - in genau einer Reiterzeile unter dem Kopf,
     die bei jeder Breite sichtbar ist; dazu genau ein Dock, das unten steht. */
  if(await page.locator('nav.qx-nav, nav.qx-tabbar, nav.v2-dock').count()!==0||await page.locator(leiste).count()!==1||await page.locator(dock).count()!==1)befund(view,width,'zwei Navigationen');
  {
   const bereiche=(await page.locator(leiste+' a').allTextContents()).map(t=>t.trim());
   /* Elliott ist ein eigenes Produkt: die alten Technik-/Chartbild-Adressen enden auf #/elliott/<T> und tragen die Elliott-Reiter. */
   const soll=['technik','elliott','elliott-nativ','chartbild'].includes(view)?['Elliott','Zählbar','Neu','Suche','Aufwärts','Abwärts']:SOLL_BEREICHE;
   if(bereiche.join('|')!==soll.join('|'))befund(view,width,'Quant-Navigation ist nicht die erwartete: '+leiste+' '+bereiche.join('|'));
   for(const fremdes of ['Discover','Research','Markets','Portfolio','Screener'])
    if(await page.locator(leiste).getByRole('link',{name:fremdes,exact:true}).count())befund(view,width,fremdes+' steht in der Quant-Navigation');
   const plaetze=(await page.locator(dock+' a').allTextContents()).map(t=>t.trim());
   if(plaetze.join('|')!==SOLL_DOCK.join('|')||await page.locator(dock+' button.menu[aria-label="Alle Module"]').count()!==1)befund(view,width,'das Dock ist nicht Home · Aktien · [Universe] · Discover · News: '+plaetze.join('|'));
  }
  /* App-Konzept 2 (Prototyp #quant, Owner 14./15.11.2026): der Quant-Start traegt seine Reiter im Inhalt (<html data-vu-tabs="inhalt">,
     nav.qp-tabs: Heute · Landkarte · Anlagestile · Screener · Forschung, dahinter die uebrigen Quant-Bereiche der Rahmen-Reiterzeile);
     die Reiterzeile des Rahmens ist dort ausgeblendet. Dann muessen diese Reiter sichtbar sein und genau so heissen - sonst gilt die
     Pruefung der Rahmen-Reiterzeile wie bisher. */
  const imInhalt=await page.evaluate(()=>document.documentElement.getAttribute('data-vu-tabs')==='inhalt');
  /* Klickentwurf Modul-Aktienseiten (Owner 17.11.2026): die Aktienseite hat keine Reiter, weder im Rahmen noch im Inhalt;
     am Seitenende stehen die Pillen „Diese Aktie in anderen Modulen“ (.vu-sothers, assets/stock-navigator.js). */
  const modulAktie=/^aktie/.test(view)||await page.locator('.vu-shead--k2').count()>0;
  if(imInhalt&&modulAktie){
   if(await page.locator('main nav.qp-tabs').count())befund(view,width,'Reiter auf der Modul-Aktienseite (Klickentwurf: keine)');
   /* Ohne Aktienkopf (unbekanntes oder nicht gefuehrtes Kuerzel) gibt es auch keine Pillen. */
   if(await page.locator('.vu-shead--k2').count()&&await page.locator('.vu-sothers').count()!==1)befund(view,width,'„Diese Aktie in anderen Modulen“ fehlt');
  }
  /* Menü im Kopf (Owner 22.11.2026): keine sichtbare Reiterzeile und keine Reiter im Inhalt; die Bereiche (dieselben Ziele wie die
     verborgene Zeile oben) öffnet der Knopf oben links, der Modul und Bereich zeigt. */
  else{
   if(await page.locator('main nav.qp-tabs').isVisible().catch(()=>false))befund(view,width,'Reiter im Inhalt noch sichtbar: main nav.qp-tabs');
   if(await page.locator(leiste).isVisible())befund(view,width,'Reiterzeile des Rahmens noch sichtbar: '+leiste);
   if(!await page.locator('vu-navigation button.world').isVisible())befund(view,width,'Knopf oben links (Modul und Bereich) nicht sichtbar');
  }
  if(!await page.locator(dock).isVisible())befund(view,width,'das Dock dieser Breite ist nicht sichtbar: '+dock);
  {
   /* Die Reiter stehen im festen Kopf; der Inhalt beginnt darunter (body-Abstand = Kopf samt Reitern). */
   const reiter=await page.locator(leiste).evaluate(n=>({unten:n.getBoundingClientRect().bottom,frei:parseFloat(getComputedStyle(document.body).paddingTop)}));
   if(reiter.frei<reiter.unten-1)befund(view,width,'die Reiterzeile liegt ueber dem Inhalt: '+JSON.stringify(reiter));
   const box=await page.locator(dock).boundingBox();
   const oben=await page.evaluate(()=>window.scrollY);
   void oben;
   if(box&&box.y+box.height<page.viewportSize().height-40)befund(view,width,'die Leiste steht nicht unten');
   if(box&&box.y+box.height>page.viewportSize().height)befund(view,width,'die Leiste ragt aus dem Bild');
  }

  /* Redesign 2027: Seiten mit den Bausteinen (VUUI) tragen qv3-Klassen; die Release-Seite laedt VUUI immer mit. */
  const v3=await page.evaluate(()=>!!globalThis.VUUI);
  if(view==='home'&&v3){
   /* Konzept Quant „Ein Profil je Aktie“ (QX01, docs/design/quant-2026-11): ein Satz zum Profil, die Suche, „Heute bei Quant“
      mit Weg zu allen Meldungen, Anlagestile, Vertrauen; Stichtag oder ehrlicher Rueckfall; Fusszeile mit Absage. */
   if(!/Profil aus (sieben|sechs) Eigenschaften/.test(await page.locator('.qv3-intro .vu-lead').innerText()))befund(view,width,'Home sagt nicht, was Quant misst');
   if(!/früher/.test(await page.locator('#qx-main').innerText()))befund(view,width,'Home verliert den historischen Marktvergleich');
   await page.locator('button.qv3-search').waitFor();
   /* App-Konzept 2: „Markt heute“ als Zeiger; antippen oeffnet alle Masse im Fenster (Dialog, Fokus hinein, Escape schliesst,
      Fokus zurueck). Fehlt die Marktlage, entfaellt der Block wie bisher. „Heute bei Quant“ steht als drei Zahlenkacheln. */
   const zeiger=page.locator('#qx-main button.qk2-regime');
   if(await zeiger.count()){
    if(!await zeiger.locator('.vu-gauge').count())befund(view,width,'Markt heute ohne Zeiger');
    await zeiger.click();
    const fenster=page.locator('#vu-pop-qk2-regime-tpl .vu-sheet-ui');
    await fenster.waitFor({timeout:5000}).catch(()=>befund(view,width,'Markt heute oeffnet kein Fenster'));
    if(await fenster.count()){
     if(await fenster.getAttribute('aria-modal')!=='true'||await fenster.getAttribute('role')!=='dialog'||!await fenster.evaluate(p=>p.contains(document.activeElement)))befund(view,width,'Fenster ohne Dialogrolle oder ohne Fokus');
     if(await fenster.locator('.qk2-measure').count()<4||!await fenster.locator('a[href="/quant/markt/"]').count()||!/Stand \d{2}\.\d{2}\.\d{4}/.test(await fenster.innerText()))befund(view,width,'Fenster Markt heute ohne Masse, Stichtag oder Weg zu den Marktdaten');
     await page.keyboard.press('Escape');
     if(await page.locator('.vu-sheet-backdrop:not([hidden])').count()||!await page.evaluate(()=>!!document.activeElement&&document.activeElement.classList.contains('qk2-regime')&&!document.documentElement.classList.contains('vu-sheet-open')))befund(view,width,'Escape schliesst das Fenster nicht, die Sperre bleibt oder der Fokus kehrt nicht zurueck');
    }
   }
   if(await page.locator('#qx-main .qk-today-host a.vu-stat').count()!==3&&!/Gerade keine Meldungen abrufbar/.test(await page.locator('#qx-main .qk-today-host').innerText()))befund(view,width,'Heute bei Quant ohne drei Zahlenkacheln');
   await page.waitForFunction(()=>/Stand \d{2}\.\d{2}\.\d{4}|Gerade keine Meldungen abrufbar/.test(document.querySelector('#qx-main').innerText),null,{timeout:30000}).catch(()=>befund(view,width,'Heute zeigt weder Zustaende mit Stichtag noch den ehrlichen Rueckfall'));
   const wege=await page.locator('#qx-main a').evaluateAll(ns=>ns.map(n=>n.getAttribute('href')||''));
   for(const ziel of ['#/meldungen','#/stile','#/methodik'])if(!wege.includes(ziel))befund(view,width,'Weg nach '+ziel+' fehlt auf Home');
   /* Owner 22.11.2026: die Fußzeile ist mit Dock ausgeblendet (Hinweise im Menü); ihr Text bleibt im Dokument. */const fuss=await page.locator('footer.qx-foot').evaluate(n=>n.textContent);if(await page.locator('footer.qx-foot').isVisible())befund(view,width,'Fusszeile am Seitenende noch sichtbar');
   if(!fuss.includes('Keine Anlageempfehlung'))befund(view,width,'Fusszeile ohne Keine Anlageempfehlung');
   /* Owner-Entscheidung 07.11.2026 (PLAN §11): Anbieter stehen zentral auf /infos/#quellen, nicht im Fuß. */
   for(const name of ['SEC EDGAR','Tiingo'])if(fuss.includes(name))befund(view,width,'Fusszeile nennt Anbieter '+name);
   await page.route('**/quant/config/market-calendar.json',route=>{absichtlich++;return route.abort();});
   await page.reload();await bereit(page,'home');
   /* Ohne Kalender bleiben Suche, Vertrauen und der Weg zu den Meldungen. */
   if(!await page.locator('#qx-main a.qv3-trust').count()||!await page.locator('button.qv3-search').count())befund(view,width,'Ohne Kalender verliert die Startseite ihre Einstiege');
   await page.unroute('**/quant/config/market-calendar.json');
   await frisch(page,hash,'home');
  }
  if(view==='home'&&!v3){
   /* HOME BEANTWORTET ZUERST DIE PRODUKTFRAGE: ein Satz, was Quant ist,
      eine Suche, und die Wege dorthin mit ihrem Ziel. */
   if(!(await page.locator('.qx-hero .q-intro-note').innerText()).includes('US-Aktien'))befund(view,width,'Home sagt nicht, was Quant prueft');
   if(!(await page.locator('.qx-hero .qx-lead').innerText()).includes('wie oft das früher besser lief als der Markt'))befund(view,width,'Home verliert den historischen Marktvergleich');
   await page.locator('button.qx-searchbox').waitFor();
   const einstiege=await page.locator('a.qx-door').evaluateAll(ns=>ns.map(n=>({titel:(n.querySelector('h2,strong')||{}).textContent||'',ziel:n.getAttribute('href')||''})));
   for(const [name,ziel] of [['Aktie analysieren','#/aktien'],['Quant Screener','#/screener'],['Strategien','#/strategien'],['Aktuelle Setups','#/screener?frage=setups']]){
    const treffer=einstiege.find(e=>e.titel.trim()===name);
    if(!treffer)befund(view,width,'Weg "'+name+'" fehlt auf Home');
    else if(treffer.ziel!==ziel)befund(view,width,'Weg "'+name+'" zeigt nicht auf '+ziel+': '+treffer.ziel);
   }
   /* "HEUTE BEI QUANT" IST KEIN ERFUNDENER FEED. Entweder stehen dort die
      ausgewerteten Zustaende MIT ihrem Stichtag, oder der ehrliche Satz,
      dass nichts abrufbar ist. Ein dritter Fall waere erfunden. */
   const heute=await page.locator('section.qx-section').filter({hasText:'Heute bei Quant'}).innerText();
   const mitStand=/\d{2}\.\d{2}\.\d{4}/.test(heute)&&/Stand|→/.test(heute);
   if(!mitStand&&!heute.includes('Gerade keine Veränderungen abrufbar'))befund(view,width,'Heute zeigt weder Zustaende mit Stichtag noch den ehrlichen Rueckfall');
   /* Quellen und die Absage an Empfehlung, Prognose, Kursziel. */
   /* Owner 22.11.2026: die Fußzeile ist mit Dock ausgeblendet (Hinweise im Menü); ihr Text bleibt im Dokument. */const fuss=await page.locator('footer.qx-foot').evaluate(n=>n.textContent);if(await page.locator('footer.qx-foot').isVisible())befund(view,width,'Fusszeile am Seitenende noch sichtbar');
   if(!fuss.includes('Keine Anlageempfehlung'))befund(view,width,'Fusszeile ohne Keine Anlageempfehlung');
   /* Owner-Entscheidung 07.11.2026 (PLAN §11): Anbieter stehen zentral auf /infos/#quellen, nicht im Fuß. */
   for(const name of ['SEC EDGAR','Tiingo'])if(fuss.includes(name))befund(view,width,'Fusszeile nennt Anbieter '+name);
   if(!await page.locator('footer.qx-foot a[href="/quant/methodology/"]').count())befund(view,width,'Fusszeile ohne Methodik im Detail');
   /* FAELLT DER KALENDER AUS, DARF DIE SEITE IHRE EINSTIEGE NICHT VERLIEREN. */
   await page.route('**/quant/config/market-calendar.json',route=>{absichtlich++;return route.abort();});
   await page.reload();await bereit(page,'home');
   if(await page.locator('a.qx-door').count()!==4)befund(view,width,'Ohne Kalender verliert die Startseite ihre Einstiege');
   await page.unroute('**/quant/config/market-calendar.json');
   await frisch(page,hash,'home');
  }
  if(view==='screener'){
   /* Konzept Quant 2026-11 (QX03): sieben Fragen als Chips, genau eine gedrueckt, „Deine Frage“ liest sie vor; jede
      Trefferzeile traegt das Profil (sechs Saeulen) und den gemessenen Wert der gesuchten Eigenschaft. */
   const fragen=page.locator('#qx-main button.vu-chip[data-question]');
   if(await fragen.count()!==7)befund(view,width,'nicht sieben Fragen: '+await fragen.count());
   if(await page.locator('#qx-main button.vu-chip[data-question][aria-pressed="true"]').count()!==1)befund(view,width,'nicht genau eine Frage gewaehlt');
   await page.locator('#qx-main button.vu-chip[data-question="momentum"]').click();
   await page.waitForFunction(()=>location.hash==='#/screener?frage=momentum'&&!document.querySelector('#qx-main .qx-loading')&&document.querySelector('#qx-main a.qk-pr'),null,{timeout:30000});
   if(await page.locator('#qx-main button.vu-chip[data-question="momentum"]').getAttribute('aria-pressed')!=='true')befund(view,width,'die gewaehlte Frage ist nicht markiert');
   if(!/Kurs lief/.test(await page.locator('.qx-sentence').innerText()))befund(view,width,'der Satz liest die Frage nicht vor');
   const zeilen=page.locator('#qx-main a.qk-pr');
   if(!await zeilen.count())befund(view,width,'der einfache Einstieg zeigt keine Treffer');
   const ohneWert=(await page.locator('#qx-main a.qk-pr .qk-sp b').allInnerTexts()).filter(t=>!/\d/.test(t));
   if(ohneWert.length)befund(view,width,'Trefferzeile ohne gemessenen Wert: '+ohneWert[0]);
   if(await page.locator('#qx-main a.qk-pr svg.vu-pmini').count()!==await zeilen.count())befund(view,width,'Trefferzeile ohne Profil');
   /* Die Methodik der Frage steht dabei: die Schwelle ist ein WERT (70),
      die Stufe daneben eine POSITION (factor-band-2.0.0) - beides gesagt. */
   await page.getByText(/Gesucht wird ein Wert von 70 oder mehr .*Die Stufe neben jeder Aktie .* ist dagegen ihre Position unter allen bewerteten Aktien/).waitFor();
   /* Und der Weg in den Profi-Modus traegt die Regel mit. */
   await page.getByRole('link',{name:'Im Profi-Modus verfeinern',exact:true}).click();
   await bereit(page,'screener');
   if(!/^#\/screener\/profi\?query=/.test(await page.evaluate(()=>location.hash)))befund(view,width,'der Profi-Modus bekommt die Regel nicht');
   if(await page.locator('.qv3-conds .qk-rc:not(.qk-add)').count()<1)befund(view,width,'Profi-Modus ohne Regel');
  }
  if(view==='screener-hoch'){
   /* Konzept Quant 2026-11 (QX03): zuerst 7 Zeilen und „Alle N zeigen“ - gezaehlt wird die ganze Liste. */
   const alle=page.locator('#qx-main button.qk-more');if(await alle.count()){await alle.first().click();await page.waitForTimeout(300);}
   const zeilen=await page.locator('#qx-main a.qk-pr').allInnerTexts();
   if(zeilen.length<20)befund(view,width,'nahe am Hoch: nur '+zeilen.length+' Zeilen');
   const mitKurs=zeilen.filter(t=>/\d+,\d+\s*\$/.test(t)&&/\d{2}\.\d{2}\.\d{4}/.test(t)).length;
   if(mitKurs<zeilen.length*0.8)befund(view,width,'nahe am Hoch: nur '+mitKurs+' von '+zeilen.length+' Zeilen mit Kurs und Datum');
  }
  if(view==='screener-profi'&&v3){
   /* Konzept Quant 2026-11 (QX03, Entscheidung 8): Profi hell, Bedingungen als Chips (Antippen oeffnet den Regler).
      Dieselben Zusagen: andere Datenbasis waehlbar, Regeln sichtbar und teilbar, eine unerfuellbare Regel liefert keine
      Treffer statt Ersatz, ungueltige Regeln werden nicht still ersetzt. */
   if(!await page.locator('#qx-main a[href*="daten=v1"]').count())befund(view,width,'screener methodologies missing');
   const chips=page.locator('.qv3-conds .qk-rc:not(.qk-add)');
   if(await chips.count()<1)befund(view,width,'Profi-Modus ohne Regel');
   if(await page.locator('.qk-pro-light').count()!==1)befund(view,width,'Profi-Modus nicht im hellen Schema');
   await page.waitForFunction(()=>document.querySelectorAll('#qx-main a.qv3-prow').length>0,null,{timeout:15000}).catch(()=>{});
   if(!await page.locator('#qx-main a.qv3-prow').count())befund(view,width,'Profi-Modus liefert nichts');
   const n=await chips.count();
   for(let k=0;k<n;k++){
    await page.locator('.qv3-conds .qk-rc:not(.qk-add)').nth(k).click();
    await page.evaluate(()=>document.querySelectorAll('#qv3-pro-edit .qv3-cond input[aria-label$=" ab"]').forEach(i=>{i.value='100';i.dispatchEvent(new Event('input',{bubbles:true}));}));
    await page.evaluate(()=>{const sh=document.getElementById('qv3-pro-edit');if(sh&&globalThis.VUUI)globalThis.VUUI.closeSheet(sh);});
    await page.waitForTimeout(250);
   }
   const leer=await page.waitForFunction(()=>/^0 Treffer$/.test((document.querySelector('.qv3-pro-n')||{}).textContent||''),null,{timeout:10000}).then(()=>true,()=>false);
   if(!leer)befund(view,width,'unerfuellbare Regel (100–100 je Bedingung): keine Antwort oder Treffer');
   else if(await page.locator('#qx-main a.qv3-prow').count())befund(view,width,'unerfuellbare Regel liefert Treffer');
   if(!/query=/.test(await page.evaluate(()=>location.hash)))befund(view,width,'die Regeln stehen nicht in der Adresse (teilen)');
   if(!await page.getByRole('button',{name:/Regeln teilen/}).count())befund(view,width,'kein Knopf „Regeln teilen“');
   await frisch(page,'#/screener/profi?query=invalid','screener');
   await page.getByText('Gespeicherte Regeln konnten nicht geöffnet werden',{exact:true}).waitFor();
   if(await page.locator('#qx-main a.qx-row, #qx-main a.qv3-prow').count())befund(view,width,'invalid rules silently replaced');
  }
  if(view==='screener-profi'&&!v3){
   /* Die Datenbasis ist waehlbar, eine Regel ist sichtbar und teilbar, und
      eine unerfuellbare Regel liefert "Keine Treffer" statt Ersatz. */
   const basis=page.getByRole('combobox',{name:'Datenbasis',exact:true});
   if(await basis.locator('option').count()<2)befund(view,width,'screener methodologies missing');
   if(!await page.locator('#qx-main a.qx-row').count())befund(view,width,'Profi-Modus liefert nichts');
   /* Ein Wert ausserhalb der Skala (999 von 100) ist entweder "keine
      Treffer" oder eine sichtbare Absage - nie das alte Ergebnis unter
      einer neuen Regel. */
   const vorher=await page.locator('#qx-main section p.qx-small').first().innerText().catch(()=>'');
   await page.getByRole('spinbutton',{name:'Vergleichswert'}).first().fill('999');
   await page.getByRole('button',{name:'Treffer anzeigen',exact:true}).click();
   const antwort=await page.waitForFunction(()=>/Keine Treffer|Regel unvollständig|nicht verfügbar|ungültig/i.test(document.querySelector('#qx-main').innerText),null,{timeout:8000}).then(()=>true,()=>false);
   if(!antwort)befund(view,width,'Regel 999 von 100: keine Antwort, das alte Ergebnis bleibt stehen ('+vorher.slice(0,40)+')');
   else if(await page.locator('#qx-main a.qx-row').count())befund(view,width,'unerfuellbare Regel liefert Treffer');
   /* Wirft die App dabei unbehandelt, ist das ein eigener Befund dieser
      Ansicht - und nicht ein namenloser Konsolenfehler am Ende. */
   const geworfen=errors.filter(e=>/INVALID_SCREEN_RULES/.test(e));
   if(geworfen.length){befund(view,width,'Regel 999 wirft unbehandelt: '+geworfen[0].slice(0,80));errors.splice(0,errors.length,...errors.filter(e=>!/INVALID_SCREEN_RULES/.test(e)));}
   await page.getByRole('spinbutton',{name:'Vergleichswert'}).first().fill('80');
   await page.getByRole('button',{name:'Treffer anzeigen',exact:true}).click();
   await page.locator('#qx-main a.qx-row').first().waitFor();
   const geteilt=await page.getByRole('link',{name:'Link zu dieser Auswahl',exact:true}).getAttribute('href');
   await frisch(page,geteilt,'screener');
   if(await page.getByRole('spinbutton',{name:'Vergleichswert'}).first().inputValue()!=='80')befund(view,width,'saved rules lost');
   /* UNGUELTIGE REGELN WERDEN NICHT STILL ERSETZT. Die Seite sagt es - und
      fuehrt dann keine Ersatzregel aus. */
   await frisch(page,'#/screener/profi?query=invalid','screener');
   await page.getByText('Gespeicherte Regeln konnten nicht geöffnet werden',{exact:true}).waitFor();
   if(await page.locator('#qx-main a.qx-row').count())befund(view,width,'invalid rules silently replaced: die Seite sagt "keine Ersatzregeln" und zeigt '+await page.locator('#qx-main a.qx-row').count()+' Treffer der Standardregel');
  }
  if(view==='strategien'&&v3){
   /* Redesign 2027 (Q03): Karten ohne Bild (Mockup), dieselben Zusagen: jeder Ansatz, seine heutigen Treffer, keine Trefferquote. */
   /* Konzept Quant 2026-11 (QX04, Entscheidung 4): ein Stil ohne Daten steht als Fussnote, nicht als Karte. */
   const karten=await page.locator('#qx-main a.qk-stc, #qx-main p[data-profile]').count();
   if(karten!==sichtbar.length)befund(view,width,'der Katalog der Anlagestile zeigt '+karten+' von '+sichtbar.length+' Ansaetzen');
   const katalog=await page.locator('#qx-main').innerText();
   if(!/Aktien erfüllen heute|erfüllen heute alle|\d[\d.]*\s+Aktien heute/.test(katalog))befund(view,width,'kein Ansatz nennt seine heutigen Treffer');
   if(!/keine (Erfolgs- oder )?Trefferquote/i.test(katalog))befund(view,width,'die Absage an eine Trefferquote fehlt');
  }
  if(view==='strategien'&&!v3){
   const karten=await page.locator('#qx-main a.qx-strat').count();
   if(karten!==sichtbar.length)befund(view,width,'der Strategie-Katalog zeigt '+karten+' von '+sichtbar.length+' Ansaetzen');
   /* Bildwelt der Anlagestile: steht seit den Paketen je Ansicht (QUANT_PACKS) in pages.js, nicht mehr auf der Aktienseite. */
   const bilder=await page.locator('#qx-main a.qx-strat img.v2-collection-image').count();
   if(bilder!==karten)befund(view,width,'Strategie-Karten ohne Bild: '+bilder+' von '+karten);
   const katalog=await page.locator('#qx-main').innerText();
   if(!/Aktien erfüllen heute alle Bedingungen/.test(katalog))befund(view,width,'kein Ansatz nennt seine heutigen Treffer');
   /* KEINE TREFFERQUOTE. */
   if(!/bewusst keine Erfolgs- oder Trefferquote/.test(katalog))befund(view,width,'die Absage an eine Trefferquote fehlt');
  }
  if(view.startsWith('strategie-')){
   const text=await page.locator('#qx-main').innerText();
   if(/Gerade nicht erreichbar/.test(text))befund(view,width,'Strategieseite faellt in die Wiederherstellung');
   /* Redesign 2027 (Q03, q03-b): „Die Regeln“ und „Erfüllen heute“ oben; die bisherige Auswertung unter „Mehr zu dieser Strategie“. */
   for(const satz of v3?['Die Regel','Erfüllen heute','Mehr zu diesem Anlagestil']:['Welche Bedingungen gelten?','Wer passt heute?'])if(!text.toLowerCase().includes(satz.toLowerCase()))befund(view,width,'fehlt: '+satz);
  }
  if(view==='aktie-nvda'){
   /* Redesign 2027 (Q07): die bisherigen Inhalte stehen vollstaendig unter den Ausklappern von Schritt 5 und 6. */
   await page.evaluate(()=>document.querySelectorAll('#qx-main details.qv3-more').forEach(d=>{d.open=true;}));
   /* DIE SIEBEN EIGENSCHAFTEN, IN DER REIHENFOLGE DES PROFILS (Konzept Quant 2026-11, Etiketten 13.11.2026: Verdient gut, Ist gewachsen, Solide Bilanz & Gewinne (16.11.2026),
      Kurs lief gut, Preis im Branchenvergleich, Ruhig für die Branche, Analysten) - dieselben sieben wie in der Engine. Eine Gesamtnote gibt es bewusst nicht. */
   const ids=await page.locator('details.qx-factor[data-factor]').evaluateAll(ns=>ns.map(n=>n.dataset.factor));
   const PROFIL=['profitability','growth','quality','momentum','value','risk','revisions'];
   if(PROFIL.slice().sort().join('|')!==factorEvidence.FACTOR_ORDER.slice().sort().join('|'))befund(view,width,'Profil und Engine kennen verschiedene Eigenschaften');
   /* Ein Faktor ohne einen Wert im Produktuniversum (Abdeckung 0, VUFactorCoverage) ruht und steht nicht in der Liste (13.11.2026). */
   const ruht=await page.evaluate(()=>Object.entries(globalThis.VUFactorCoverage||{}).filter(([,n])=>n===0).map(([k])=>k));
   const ERWARTET=PROFIL.filter(k=>!ruht.includes(k));
   if(ids.join('|')!==ERWARTET.join('|'))befund(view,width,'factor order drifted: '+ids.join('|')+' (erwartet '+ERWARTET.join('|')+')');
   await page.getByText(/Der Quant Score fasst die Profilwerte gewichtet zusammen/).first().waitFor();
   /* Quant Daily Usefulness: Pro/Contra hat einen eigenen Abschnitt (#dafuer). */
   const gruppen=(await page.locator('#dafuer .qx-pc-col h3').allTextContents()).map(t=>t.trim());
   if(gruppen.join('|')!=='Stärken laut Kennzahlen|Schwächen laut Kennzahlen')befund(view,width,'Pro/Contra ohne Stärken/Schwächen laut Kennzahlen: '+gruppen.join('|'));
   /* Owner-Mockup 23.10.2026: "Was ist jetzt wichtig?" steht bei den Aktuellen Veraenderungen und traegt den Radar-Stand;
      neben dem Chart steht das Quant-Ergebnis. */
   if(!await page.locator('.qx-verdict-card').count())befund(view,width,'Quant-Ergebnis fehlt neben dem Chart');
   const jetzt=await page.locator('#veraenderung').innerText();
   if(!/Was ist jetzt wichtig\?/.test(jetzt))befund(view,width,'"Was ist jetzt wichtig?" fehlt bei den Veraenderungen');
   /* "Was ist jetzt wichtig?" (Revision UIP-R3, Issue #1289): geprueft wird der GERENDERTE, fachlich gueltige Zustand gegen das, was die
      Produkt-API fuer diese Aktie veroeffentlicht (getRadarCard, wie bei setupDir unten), nicht ein bestimmter Wortlaut. Gewartet wird
      mit der bisherigen Grenze von 30 s (Playwright-Standard) darauf, dass der Platzhalter "wird geladen" verschwindet. Das Urteil
      steht in scripts/vu2/qa-now-block.mjs und hat Gegenproben in quant/tests/browser-qa-now-block.test.mjs. */
   await page.waitForFunction(()=>{const n=document.querySelector('#veraenderung .q-now');return !!n&&!/wird geladen/.test(n.textContent||'');},null,{timeout:30000});
   {
    const nowExpected=await page.evaluate(async()=>{const g=globalThis,ticker=location.hash.split('/')[2];
     const api=g.VUProductServices.create({loadJSON:g.QuantShell.loadJSON,displayPolicy:g.VUDisplayPolicy,queryEngine:g.VUQuery});
     const r=await api.getRadarCard(ticker).catch(()=>null);
     const card=r&&r.state==='AVAILABLE'?r.card:null;
     /* Verfuegbar heisst: der Radar hat diesen Titel ausgewertet (Zeile im Scherben). Eine Karte entsteht im Erzeuger
        (scripts/quant/build-quant-radar.mjs) nur fuer Titel mit Ereignissen; ohne Karte gilt "keine neue Veraenderung". */
     return {available:Boolean(r&&r.state==='AVAILABLE'),events:card&&Array.isArray(card.events)?card.events.map(e=>({explanation:e.explanation})):[],
      nextOpen:card&&card.next&&Array.isArray(card.next.open)?card.next.open.length:0};});
    const nowDom=await page.evaluate(()=>{const n=document.querySelector('#veraenderung .q-now');if(!n)return null;
     const t=e=>((e&&e.textContent)||'').trim();
     return {loading:/wird geladen/.test(n.textContent||''),
      eventItems:[...n.querySelectorAll('ul.q-events > li.q-ev')].map(li=>({label:t(li.querySelector('b')),explanation:t(li.querySelector('span')),date:t(li.querySelector('small'))})),
      none:n.querySelectorAll('p.q-now-none').length,
      nextLines:[...n.querySelectorAll('p.q-now-line')].map(t),
      empty:[...n.querySelectorAll('p.qx-small')].map(t)};});
    for(const m of judgeNowBlock(nowExpected,nowDom))befund(view,width,'"Was ist jetzt wichtig?": '+m);
   }
   /* Setup & Trigger in Alltagssprache; Backtests mit gemessenem Grund. */
   const setupText=await page.locator('#setup').innerText();
   /* Richtung des veroeffentlichten Basisszenarios (Owner-Freigabe 01.11.2026, nur diese Pruefung): unabhaengig von der
      Karte ueber die Produkt-API gelesen, dieselbe Regel wie scripts/quality/vu3-regression-qa.mjs (setupDirection).
      Aufwaerts: "Zone laut Methode" und "Ungültig-Marke laut Methode" (Wortwahl, Konzept Quant 2026-11). Abwaerts: Abbruch nach oben
      ("Ungültig laut Methode"), kein Einstieg, keine Regelcheckliste. Ohne Szenario bleibt die strenge Aufwaerts-Erwartung. */
   const setupDir=await page.evaluate(async()=>{const g=globalThis,ticker=location.hash.split('/')[2];
    const api=g.VUProductServices.create({loadJSON:g.QuantShell.loadJSON,displayPolicy:g.VUDisplayPolicy,queryEngine:g.VUQuery});
    const ws=await api.getTechnicalWorkspace(ticker).catch(()=>null);
    if(!ws||ws.state!=='AVAILABLE'||!(ws.scenarios||[]).length)return null;
    const ts=ws.tradeSetup||null,sc=ws.scenarios.find(x=>ts&&x.id===ts.scenarioId)||ws.scenarios.find(x=>x.kind==='PRIMARY')||null;
    return sc&&sc.direction?sc.direction:null;});
   if(setupDir&&setupDir!=='BULLISH'){
    if(!setupText.includes('Ungültig laut Methode'))befund(view,width,'Setup-Karte im Abwaertsszenario ('+setupDir+') ohne "Ungültig laut Methode"');
    /* Nur die Marken-Zeile: der Aufklapper darunter nennt beide Begriffe als Titel (Konzept Quant 2026-11). */
    const marken=await page.locator('#setup .q-levels').first().innerText().catch(()=>'');
    for(const w of ['Zone laut Methode','Ungültig-Marke laut Methode'])if(marken.includes(w))befund(view,width,'Setup-Karte im Abwaertsszenario ('+setupDir+') mit "'+w+'"');
    if(await page.locator('#setup .q-check-count').count())befund(view,width,'Setup-Karte im Abwaertsszenario ('+setupDir+') mit Regelcheckliste');
   } else for(const w of ['Zone laut Methode','Ungültig-Marke laut Methode'])if(!setupText.includes(w))befund(view,width,'Setup-Karte ohne "'+w+'"');
   /* Evidence Experience: zwei Stufen, kein Zertifizierungsstand (Owner 01.01.2027). */
   /* VU3-Finalisierung: die Stufen stehen in "Einzelheiten und Methodik" - zuerst aufklappen, dann lesen (wie die Faktoren). */
   {await page.locator('#historie details').evaluateAll(ds=>ds.forEach(d=>{d.open=true;}));
    const hist=await page.locator('#historie').innerText();
    if(!/A · Diese Aktie selbst/i.test(hist)||!/B · Marktweit getestetes Regelereignis/i.test(hist)||/zertifizierter Backtest/i.test(hist))befund(view,width,'Rueckblick ohne Stufen A/B oder mit Zertifizierungsstand');}
   /* Bedeutung ist zu, bis jemand fragt - und oeffnet dann bis zu den Rohdaten. */
   const first=page.locator('details.qx-factor').first();
   if(await first.evaluate(d=>d.open))befund(view,width,'factor evidence not progressively disclosed');
   await first.locator('summary').click();
   await first.locator('[data-component]').first().waitFor();
   await first.locator('details.qx-more > summary').first().click();
   await first.locator('.qx-code').first().waitFor();
   await first.locator('summary').first().click();
   /* EIN CHART: elf Zeitraeume, Max und zurueck. */
   if(await page.locator('section.qc-chart').count()!==1)befund(view,width,'nicht genau ein Chart');
   if(await page.locator('.qx-quote').count()!==1)befund(view,width,'nicht genau ein Kurs im Kopf');
   await page.locator('section.qc-chart').getByRole('button',{name:'Max',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('section.qc-chart').dataset.range==='MAX');
   if(!await page.locator('section.qc-chart .qc-plot svg').count())befund(view,width,'MAX chart missing');
   await page.locator('section.qc-chart').getByRole('button',{name:'1J',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('section.qc-chart').dataset.range==='1Y');
   /* Die Abschnitte der Analyse und die Vertiefungen. */
   const abschnitte=await page.locator('#qx-main section[id]').evaluateAll(ns=>ns.map(n=>n.id));
   /* Reihenfolge nach dem Konzept Quant „Ein Profil je Aktie“ (QX05): sechs Kapitel, die Geschäftszahlen als Kapitel 6. */
   const soll=['einordnung','dafuer','veraenderung','setup','strategie','technik','historie','zahlen','grenzen'];
   for(const id of soll)if(!abschnitte.includes(id))befund(view,width,'Abschnitt fehlt: '+id);
   const ist=abschnitte.filter(id=>soll.includes(id));
   if(ist.join('|')!==soll.filter(id=>ist.includes(id)).join('|'))befund(view,width,'Abschnitte in falscher Reihenfolge: '+ist.join('|'));
   const grenzen=await page.locator('#grenzen').evaluate(n=>n.textContent);/* Owner 22.11.2026: „Daten & Methodik“ ist mit Dock ausgeblendet, der Text bleibt im Dokument */
   /* Owner-Entscheidung 07.11.2026: Stand ja, Anbieternamen nein (zentral auf /infos/#quellen). */
   if(!/Daten & Methodik/.test(grenzen))befund(view,width,'Daten und Grenzen ohne Daten & Methodik');
   for(const q of ['Tiingo','SEC EDGAR'])if(grenzen.includes(q))befund(view,width,'Daten und Grenzen nennt Anbieter '+q);
   if(!/\d{2}\.\d{2}\.\d{4}/.test(await page.locator('.qx-quote').innerText()))befund(view,width,'Kurs ohne Datum');
   if(!/keine Prognose/i.test(await page.locator('#historie').innerText()))befund(view,width,'Historical Replay ohne Prognose-Absage');
   await page.locator('#technik').getByRole('link',{name:'Chartbild öffnen',exact:true}).waitFor();
   /* Elliott nur im Chartbild: keine V1-Zaehlung ("Validierte Zaehlung", "Method Fit") auf der Aktienseite. */
   if(/Validierte Zählung|Method Fit|Elliott-Wellen\b/.test(await page.locator('#technik').innerText()))befund(view,width,'V1-Elliott auf der Aktienseite');
   await page.locator('#zahlen').getByRole('link',{name:'Entwicklung über die Jahre',exact:true}).waitFor();
   /* Barrierefreier Name der Seitenueberschrift (Rolle heading, Ebene 1) gegen den vorgesehenen Namen. */
   if(!await page.locator('.qx-stock-hero').getByRole('heading',{level:1,name:nvdaHeadName,exact:true}).count())befund(view,width,'Name weicht vom Verzeichnis ab');
   /* Die sechs Pillen (Live-Befund 24.10.2026): Ein Klick markiert immer die gewaehlte Pille - auf dem Desktop-Raster
      stehen zwei Karten nebeneinander, dort markierte das Beobachtungsband die rechte. Danach: Scrollen (Desktop)
      und Wischen (Mobil) markieren den Bereich, der vorne steht. */
   /* Konzept Quant 2026-11 (QX05, Entscheidung 7): keine zweite Schritt-Leiste; sechs Kapitel in fester Reihenfolge,
      standardmäßig zugeklappt, offene merkt sich das Gerät. */
   {const kap=await page.locator('#qx-main details.qk-chap').evaluateAll(ds=>ds.map(d=>d.dataset.chap));
    if(kap.join('|')!=='einordnung|dafuer|veraenderung|setup|historie|zahlen')befund(view,width,'nicht die sechs Kapitel: '+kap.join('|'));
    if(await page.locator('.qv2-toc').count())befund(view,width,'zweite Schritt-Leiste unter der Perspektiven-Leiste');
    const gemerkt=await page.evaluate(()=>{const d=document.querySelector('#qx-main details.qk-chap[data-chap="dafuer"]');d.open=false;d.dispatchEvent(new Event('toggle'));d.open=true;d.dispatchEvent(new Event('toggle'));return localStorage.getItem('vu.quant.kapitel.v1')||'';});
    if(!/dafuer/.test(gemerkt))befund(view,width,'offenes Kapitel wird nicht gemerkt');
    await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));}
  }
  if(view==='radar'){
   /* MELDUNGEN (Konzept Quant 2026-11, QX02): eine Zeile je Aktie, Details im Sheet mit Datum und Weg zur Aktie;
      die Sortierregel steht offen da; Chips filtern nach Art. */
   const zeilen=page.locator('button.qk-mr');
   if(!await zeilen.count())befund(view,width,'Meldungen ohne Zeilen');
   const hoehe=await page.evaluate(()=>document.querySelector('#qx-main').getBoundingClientRect().height);
   if(hoehe>1600)befund(view,width,'Meldungen am Anfang zu lang: '+Math.round(hoehe)+' px');
   /* App-Konzept 2: Stichtag und Erklaersatz stehen einen Tipp entfernt im Fenster (Knopf neben der Ueberschrift traegt den Stichtag). */
   const info=page.locator('#qx-main .qv3-intro button.qk2-info.has-date');
   if(await info.count()!==1)befund(view,width,'Seitenkopf ohne Knopf mit Stichtag');
   else{await info.click();const erkl=await page.locator('#qk2-info-sheet .vu-sheet-ui').innerText({timeout:5000}).catch(()=>'');
    if(!/Stand \S+ \d{2}\.\d{2}\./i.test(erkl)||!/Eine Zeile je Aktie/.test(erkl))befund(view,width,'Erklaerfenster ohne Stichtag oder Erklaersatz');
    await page.keyboard.press('Escape');if(await page.locator('#qk2-info-sheet').count())befund(view,width,'Erklaerfenster bleibt offen');}
   await zeilen.first().click();
   const sheet=page.locator('#qk-meld-sheet');
   await sheet.locator('a.q-rc-head[href*="/aktie/"]').waitFor({timeout:5000}).catch(()=>befund(view,width,'Meldung ohne Link zur Aktie'));
   if(!/Stand \d{2}\.\d{2}\.\d{4}/.test(await sheet.innerText().catch(()=>'')))befund(view,width,'Meldung ohne Datum');
   await sheet.locator('[data-close]').click().catch(()=>{});
   /* "keine Gesamtnote" ist die Absage, nicht die Note. */
   const radarText=await page.locator('#qx-main').innerText();
   if(/(?<![Kk]eine )Gesamtnote|\b(Kaufen|Verkaufen|Kursziel)\b/i.test(radarText))befund(view,width,'Meldungen mit Noten- oder Handlungssprache');
   const regel=await page.locator('details.qk-how').evaluate(d=>{d.open=true;return d.innerText;}).catch(()=>'');
   if(!/radar-priority-1\.0\.0/.test(regel))befund(view,width,'Sortierregel nicht offen gelegt');
   await page.locator('.qk-chips button[data-filter="setups"]').click();
   if(await page.locator('.qk-chips button[data-filter="setups"]').getAttribute('aria-pressed')!=='true')befund(view,width,'Filter nicht markiert');
  }
  if(view==='aktie-jpm'){
   /* A bank keeps its industry template instead of inventing factors. */
   if(await page.locator('details.qx-factor').count()!==factorEvidence.FACTOR_ORDER.length-GESCHLOSSEN.filter(k=>factorEvidence.FACTOR_ORDER.includes(k)).length)befund(view,width,'factor DNA incomplete for JPM');
   await alleAufklappen(page);
   if(!/Branchenvorlage/.test(await page.locator('#qx-main').innerText()))befund(view,width,'Branchenvorlage ungenannt');
  }
  if(view==='aktie-aaac'){
   /* Variante B (Steuerung 05.11.2026): ein belegter ETF ist nicht im Aktien-Produktuniversum. Vorher: Kurs und
      Verlauf ohne Aktienaussage; jetzt: benannte Absage mit Name und Papierart, ohne Chart und ohne Aktienaussage. */
   if(await page.locator('.qx-verdict-card').count()||await page.locator('details.qx-factor').count())befund(view,width,'ETF traegt eine Aktienaussage');
   if(await page.locator('section.qc-chart').count())befund(view,width,'ETF zeigt einen Kursverlauf als Aktie');
   const kopf=(await page.locator('main h1').innerText()).trim(),text=await page.locator('#qx-main').innerText();
   if(!kopf||kopf==='Aktie nicht gefunden'||kopf===ETF_TICKER)befund(view,width,'ETF ohne Namen in der Absage');
   if(!(await page.locator('#qx-main [class*=tag]').allTextContents()).some(t=>t.trim()==='ETF'))befund(view,width,'Papierart ETF ungenannt');
   if(!/keine Aktie/.test(text))befund(view,width,'Absage ohne Grund');
  }
  if(view==='aktie-edva'){
   /* Datenarm heisst reduziert, nicht kaputt: kein Code, die Luecken benannt. */
   const text=await page.locator('#qx-main').innerText();
   if(/\b[A-Z]{3,}_[A-Z][A-Z_]{2,}\b/.test(text))befund(view,width,'interner Code im Haupttext');
   if(!/Was fehlt/.test(await page.locator('#grenzen').innerText()))befund(view,width,'die Luecken sind nicht benannt');
  }
  let danach=null;
  if(view==='aktie-unbekannt'){
   if((await page.locator('main h1').innerText()).trim()!=='Aktie nicht gefunden')befund(view,width,'unbekanntes Kuerzel ohne Absage');
   danach=async()=>{await page.locator('#qx-main').getByRole('link',{name:'Aktie suchen',exact:true}).click();await bereit(page,'aktien');};
  }
  if(view==='technik'||view==='elliott'||view==='elliott-nativ'||view==='chartbild'){
   /* Konzept EHV (EX03): Elliott auf der Aktie – zaehlbar (Muster, Chart mit Ungueltig-Marke, Lesart in drei Saetzen, Kapitel)
      oder ehrliche Absage mit den Wegen zu Technical und zur Zaehlbar-Liste. Kein zweiter technischer Ausblick, keine Ziele.
      ?elliott=1 bzw. ?ansicht=profi oeffnet die Profi-Ansicht mit der Elliott-Strukturdeutung. */
   await page.locator('#qx-main .cb-ew-say, #qx-main .cb-ew-none').first().waitFor();
   const text=await page.locator('#qx-main').innerText();
   if(/Technischer Ausblick|Zielbereich|Ziel 1|abwarten/.test(text))befund(view,width,'Ziel oder zweiter Ausblick im Elliott-Bild');
   if(await page.locator('#qx-main .cb-ew-say').count()){
    await page.locator('#qx-main .cb-chart svg').first().waitFor();
    if(!/Ungültig/i.test(text))befund(view,width,'keine Ungueltig-Marke');
    if(await page.locator('#qx-main .cb-story-r').count()!==3)befund(view,width,'nicht drei Saetze');
    if(await page.locator('#qx-main details.cb-ep').count()<3)befund(view,width,'Kapitel fehlen');
   }else if(!/Chart-Lage in Technical/.test(text)||!/Aktien mit sauberer Zählung/.test(text))befund(view,width,'Absage ohne Wege');
   if(/Validierte Zählung|Method Fit/.test(text))befund(view,width,'V1-Elliott-Wortlaut im Chartbild');
   if(view==='elliott'||view==='elliott-nativ'){
    await page.locator('#qx-main section.cb-pro').waitFor();
    if(!/Elliott/i.test(await page.locator('#qx-main section.cb-pro').innerText()))befund(view,width,'Profi-Ansicht ohne Elliott');
   }
  }
  if(view==='chart'&&v3){
   /* Redesign 2027 (Q09): Perspektive Chart bleibt in Quant - Urteil, Chart mit Zonen, Szenarien, Historie gegen Zufall, Zeitreise. */
   await page.locator('#qx-main .qv3-ch-h').waitFor();
   if(!await page.locator('#qx-main .qv3-ch-chart svg .qv3-ch-zone').count())befund(view,width,'Chart ohne Zonen');
   if(!/Szenari/.test(await page.locator('#qx-main').innerText()))befund(view,width,'Szenarien fehlen');
   if(!/Zufall/.test(await page.locator('#qx-main').innerText()))befund(view,width,'Historie ohne Zufallsvergleich');
   if(!await page.locator('#qx-main input.qv3-ch-range').count())befund(view,width,'Zeitreise fehlt');
   if(!(await page.evaluate(()=>location.hash)).startsWith('#/aktie/'+chartTicker+'/chart'))befund(view,width,'Chart verlaesst Quant');
  }
  if(view==='chartlagen'){
   if(!/Chart|Lage/i.test(await page.locator('#qx-main').innerText()))befund(view,width,'Chartlagen leer');
   /* Redesign 2027 (Q06): Lage als Urteil, Regel der Reihe, Eigene Auswahl als Sheet mit Ergebnis erst nach dem Filtern. */
   if(v3){
    await page.locator('#qx-main .qv3-lage').first().waitFor();
    if(!await page.locator('#qx-main .qv3-lage .vu-verdict').count())befund(view,width,'Lage ohne Urteil');
    if(!/Die Regel/.test(await page.locator('#qx-main .qv3-lrule').innerText()))befund(view,width,'Regel der Reihe fehlt');
    await page.locator('#qx-main .qv3-lown').click();
    await page.locator('#qv3-lagen-sheet [data-go]').click();
    await page.locator('#qx-main .qv3-lownout .qv3-lage, #qx-main .qv3-lownout .vu-blank').first().waitFor({timeout:10000}).catch(()=>befund(view,width,'Eigene Auswahl ohne Ergebnis'));
   }
  }
  if(view==='zahlen'&&v3){
   /* Redesign 2027 (Q08): Berichtsart als Segment, Kennzahl als Chips - dieselben Zusagen: 12 Monate gezeigt oder begruendet,
      die Auswahl steht in der Adresse und kommt nach dem Neuladen wieder, die Quelle steht dabei. */
   await page.locator('#qx-main .qv3-period').waitFor();
   await page.locator('#qx-main .qv3-period button[data-id="ttm"]').click();
   await page.waitForFunction(()=>/Zwölfmonats|Letzte 12 Monate/.test(document.querySelector('#qx-main').innerText),null,{timeout:15000}).catch(()=>befund(view,width,'TTM weder gezeigt noch begruendet'));
   await page.locator('#qx-main .qv3-period button[data-id="annual"]').click();
   const zweite=page.locator('#qx-main .qv3-mchips button').nth(1);const kennzahl=await zweite.getAttribute('data-id');await zweite.click();
   await page.waitForFunction(k=>location.hash.includes('kennzahl='+k),kennzahl,{timeout:10000}).catch(()=>{});
   await page.reload();await bereit(page,'zahlen');await page.locator('#qx-main .qv3-mchips').waitFor();
   if(await page.locator('#qx-main .qv3-mchips button[aria-pressed="true"]').getAttribute('data-id')!==kennzahl)befund(view,width,'history link lost state');
   {const z=await page.locator('#qx-main').innerText();/* Owner-Entscheidung 07.11.2026: Anbieter auf /infos/#quellen, hier Stand und Herkunft ohne Anbieternamen. */if(/SEC EDGAR/.test(z))befund(view,width,'Zahlen nennen Anbieter SEC EDGAR');if(!/Rückblickende Ansicht|Aufbereitung vom/.test(z))befund(view,width,'Zahlen ohne Stand/Herkunft');}
  }
  if(view==='zahlen'&&!v3){
   await page.locator('#qx-main svg').first().waitFor();
   await page.getByRole('combobox',{name:'Berichtsart',exact:true}).selectOption('ttm');
   await page.waitForFunction(()=>!document.querySelector('#qx-main .qx-loading'));
   const ttm=await page.locator('#qx-main').innerText();
   if(!/Zwölfmonatswerte noch nicht verfügbar|Letzte 12 Monate/.test(ttm))befund(view,width,'TTM weder gezeigt noch begruendet');
   await page.getByRole('combobox',{name:'Berichtsart',exact:true}).selectOption('annual');
   await page.getByRole('combobox',{name:'Kennzahl',exact:true}).selectOption({index:1});
   await page.waitForFunction(()=>!document.querySelector('#qx-main .qx-loading'));
   const kennzahl=await page.getByRole('combobox',{name:'Kennzahl',exact:true}).inputValue();
   /* Die Auswahl steht in der Adresse und kommt nach einem Neuladen wieder. */
   await page.reload();await bereit(page,'zahlen');
   if(await page.getByRole('combobox',{name:'Kennzahl',exact:true}).inputValue()!==kennzahl)befund(view,width,'history link lost state');
   {const z=await page.locator('#qx-main').innerText();/* Owner-Entscheidung 07.11.2026: Anbieter auf /infos/#quellen, hier Stand und Herkunft ohne Anbieternamen. */if(/SEC EDGAR/.test(z))befund(view,width,'Zahlen nennen Anbieter SEC EDGAR');if(!/Rückblickende Ansicht|Aufbereitung vom/.test(z))befund(view,width,'Zahlen ohne Stand/Herkunft');}
  }
  if(view==='vergleich'){
   if(await page.locator('#qx-main table thead th').count()!==3)befund(view,width,'Vergleich ohne zwei Spalten');
   if(await page.locator('#qx-main table tbody td.num').count()<10)befund(view,width,'full comparison evidence missing');
   await frisch(page,'#/vergleich/NVDA,NVDA','vergleich');
   if(await page.locator('#qx-main table').count())befund(view,width,'doppelte Auswahl wird still verglichen');
   await page.getByText('Auswahl prüfen',{exact:true}).waitFor();
  }
  if(view==='methodik'){
   const themen=v3?new Set(await page.locator('#qx-main a[href^="#/methodik/"]').evaluateAll(ns=>ns.map(n=>n.getAttribute('href').split('?')[0]))).size:await page.locator('#qx-main .qx-method-grid a').count();
   if(themen!==10)befund(view,width,'nicht zehn Methodik-Themen ('+themen+')');
   if(v3)await page.locator('#qx-main a[href="/quant/data-inspector/"]').first().waitFor();   /* Owner 19.12.2026: „Technische Dokumentation“ nicht mehr auf der Übersicht (Steckbrief); der Meldedateninspektor bleibt */
   else await page.getByRole('link',{name:/Methodik im Detail/}).first().waitFor();
  }
  if(view==='nicht-gefunden'){
   await page.getByRole('heading',{name:'Diese Seite gibt es nicht',exact:true}).waitFor();
   danach=async()=>{await page.getByRole('link',{name:'Zur Startseite',exact:true}).click();await bereit(page,'home');};
  }
  await auditAccessibility(page,view,width);
  await page.screenshot({path:out+'/'+view+'-'+width+'.png',fullPage:true});if(width===390){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:out+'/'+view+'-390-viewport.png'});}
  if(danach)await danach();
  checks.push({view,width,pass:true});
 });}

 /* AUSFALLBILDER. */
 await versuch('panel-outage',width,async()=>{
  /* Faellt das Faktor-Panel aus, bleiben Identitaet, Kurs und Chart. */
  await page.route('**/quant/data/sec/quant-factor-inputs.json',route=>{absichtlich++;return route.abort();});
  await frisch(page,'#/aktie/NVDA','aktie');
  await page.locator('.qx-stock-hero h1').filter({hasText:'NVIDIA'}).waitFor();
  if(await page.locator('section.qc-chart').count()!==1||await page.locator('.qx-quote').count()!==1)befund('panel-outage',width,'panel outage hid independent canonical intelligence');
  await page.unroute('**/quant/data/sec/quant-factor-inputs.json');
  /* Faellt die Kurshistorie aus, erfindet der Chart keinen Verlauf. */
  for(const p of ['**/quant/data/market/discover-series/**','**/quant/data/market/golden-preview/daily/**','**/quant/data/market/intraday/**','**/quant/data/market/discover-series-long/**','**/discover/data/stocks/**'])await page.route(p,route=>{absichtlich++;return route.abort();});
  await frisch(page,'#/aktie/NVDA','aktie');
  await page.waitForFunction(()=>{const c=document.querySelector('section.qc-chart');return c&&(c.dataset.range||c.querySelector('.qc-empty:not(:empty)'));},null,{timeout:10000}).catch(()=>{});
  if(await page.locator('section.qc-chart .qc-plot svg').count())befund('panel-outage',width,'history outage fabricated a chart');
  if(!await page.locator('section.qc-chart .qc-empty').count())befund('panel-outage',width,'history outage without a stated reason');
  for(const p of ['**/quant/data/market/discover-series/**','**/quant/data/market/golden-preview/daily/**','**/quant/data/market/intraday/**','**/quant/data/market/discover-series-long/**','**/discover/data/stocks/**'])await page.unroute(p);
  await page.screenshot({path:out+'/history-outage-'+width+'.png',fullPage:true});
  checks.push({view:'canonical-identity-panel-outage',width,pass:true});
 });
 await versuch('render-failure-recovery',width,async()=>{
  /* Scheitert eine Seite als Ganzes, steht eine Wiederherstellung mit
     Ueberschrift da - und "Erneut versuchen" fuehrt zurueck zur Seite. Die
     Stoerung wird VOR der Initialisierung in das ausgelieferte Skript
     eingesetzt und wirkt genau einmal. */
  const serviceRoute=/\/quant\/(?:release-bundle|app\/pages)\.js(?:\?v=[a-f0-9]+)?$/;
  await page.route(serviceRoute,async route=>{const response=await route.fetch();const injected=`
Object.defineProperty(window,'QXPages',{configurable:true,set(pages){
 let einmal=true;const home=pages.home;
 Object.defineProperty(window,'QXPages',{configurable:true,writable:true,value:{...pages,home:async(...a)=>{if(einmal){einmal=false;throw Error('QA injected render failure');}return home(...a);}}});
}});
`;
   await route.fulfill({response,body:injected+await response.text()});});
  const vorher=errors.length;
  await page.goto('about:blank');await page.goto(Q+'#/');await bereit(page,'home');
  errors.length=vorher;
  await page.getByText('Gerade nicht erreichbar',{exact:true}).waitFor();
  if(await page.locator('h1').count()!==1)befund('render-failure-recovery',width,'die Wiederherstellung traegt '+await page.locator('h1').count()+' Ueberschriften');
  if(await page.locator('#qx-main a.qx-door, #qx-main a.vu-navcard').count())befund('render-failure-recovery',width,'failed render retained partial content');
  await page.screenshot({path:out+'/render-recovery-'+width+'.png',fullPage:true});
  await page.unroute(serviceRoute);
  await page.getByRole('button',{name:'Erneut versuchen',exact:true}).click();
  await bereit(page,'home');
  /* Premium-Hero: kurze H1, vollständiger Nutzen und Methodik bleiben sichtbar. */
  if(await page.locator('#qx-main .qv3').count()){
   /* Redesign 2027 (Q01): kurze Frage als H1, Nutzen in einem Satz. */
   await page.locator('#qx-main h1').filter({hasText:'Was hat sich heute verändert?'}).waitFor();
   /* Konzept Quant 2026-11 (QX01): ein Satz zum Profil. */
   await page.locator('#qx-main .qv3-intro .vu-lead').filter({hasText:/Profil aus (sieben|sechs) Eigenschaften/}).waitFor();
  } else {
  await page.locator('#qx-main h1').filter({hasText:'Jeden Tag sehen, was sich verändert.'}).waitFor();
  await page.locator('#qx-main .q-hero-lead').filter({hasText:'wie oft das früher besser lief als der Markt'}).waitFor();
  await page.locator('#qx-main .q-intro-note').filter({hasText:'Quant beobachtet über 5.000 US-Aktien nach festen Regeln'}).waitFor();
  }
  checks.push({view:'render-failure-recovery',width,pass:true});
 });

 /* TASTATUR: Sprunglink zuerst, Suchdialog mit Fokusfalle und
    Fokus-Rueckgabe, "/" und Strg+K oeffnen ihn, Pfeiltasten und Enter
    waehlen einen Treffer. */
 await versuch('keyboard-navigation',width,async()=>{
  await frisch(page,'#/aktie/NVDA','aktie');
  /* Die Aktienanalyse gehoert zum Bereich AKTIEN und markiert ihn. */
  /* Klickentwurf Modul-Aktienseiten (Owner 17.11.2026): ohne Reiterzeile; die Aktienseite traegt im Kopf das Modul-Etikett „Quant“. */
  if(!/Quant/.test(await page.locator('.vu-shead-mod').first().textContent({timeout:15000}).catch(()=>'')))befund('keyboard-navigation',width,'Modul-Etikett Quant fehlt im Aktienkopf');
  await page.keyboard.press('Tab');if(!await page.locator('a.qx-skip').evaluate(e=>e===document.activeElement))befund('keyboard-navigation',width,'skip link not first');
  await page.keyboard.press('Enter');if(!await page.locator('main#qx-main').evaluate(e=>e===document.activeElement))befund('keyboard-navigation',width,'skip target not focused');
  /* Die Quant-Suche steht prominent im Hero der Startseite (die Kopfzeile ist
     seit 10/2026 die gemeinsame Shell); dazu / und Strg+K ueberall in Quant. */
  await frisch(page,'#/','home');
  const searchButton=page.locator('button.qx-searchbox, button.qv3-search').first();await searchButton.focus();await page.keyboard.press('Enter');
  const dialog=page.locator('dialog.qx-dialog');await dialog.waitFor();
  const searchInput=dialog.locator('input[type=search]');
  if(!await searchInput.evaluate(e=>e===document.activeElement))befund('keyboard-navigation',width,'search input not focused on open');
  await searchInput.fill('NVDA');
  await dialog.locator('#qx-search-list a.qx-hit').filter({hasText:'NVDA'}).first().waitFor();
  await dialog.getByRole('status').filter({hasText:/Treffer/}).waitFor();
  /* Ein zweites Strg+K bei offenem Dialog darf die Eingabe nicht verlieren. */
  await page.keyboard.press('Control+k');if(await searchInput.inputValue()!=='NVDA')befund('keyboard-navigation',width,'repeated command lost query ("'+await searchInput.inputValue()+'")');
  await searchInput.fill('NVDA');await dialog.locator('#qx-search-list a.qx-hit').first().waitFor();
  for(let i=0;i<12;i++){await page.keyboard.press(i<6?'Tab':'Shift+Tab');if(!await dialog.evaluate(e=>e.contains(document.activeElement))){befund('keyboard-navigation',width,'focus escaped modal');break;}}
  await page.keyboard.press('Escape');
  if(await dialog.evaluate(d=>d.open))befund('keyboard-navigation',width,'command dialog keyboard exit failed');
  if(!await searchButton.evaluate(e=>e===document.activeElement))befund('keyboard-navigation',width,'search focus not restored');
  /* "/" und Strg+K oeffnen die Suche; Pfeil runter und Enter oeffnen den Treffer. */
  await page.locator('main#qx-main').focus();
  await page.keyboard.press('/');await dialog.waitFor();
  if(!await dialog.evaluate(d=>d.open))befund('keyboard-navigation',width,'"/" oeffnet die Suche nicht');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  if(!await dialog.evaluate(d=>d.open))befund('keyboard-navigation',width,'Strg+K oeffnet die Suche nicht');
  await searchInput.fill('TSLA');await dialog.locator('#qx-search-list a.qx-hit').filter({hasText:'TSLA'}).first().waitFor();
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  /* App-Konzept 2 (Owner 16./17.11.2026): Enter wirkt wie ein Tipp auf die Aktie - die Suche schliesst und die Aktien-Vorschau
     des Rahmens oeffnet („Ganz öffnen“ fuehrt auf /aktie/#/TSLA); ohne Vorschau-Daten geht der Link selbst auf. */
  await page.waitForFunction(()=>!document.querySelector('dialog.qx-dialog[open]')&&(document.querySelector('a[data-vsk-open]')||/TSLA/.test(location.pathname+location.hash)),null,{timeout:30000});
  if(await dialog.evaluate(d=>d.open).catch(()=>false))befund('keyboard-navigation',width,'Dialog bleibt nach der Auswahl offen');
  await frisch(page,'#/aktie/TSLA','aktie');
  await page.locator('.qx-stock-hero h1').filter({hasText:'Tesla'}).waitFor();
  await auditAccessibility(page,'canonical-stock-tsla',width);
  checks.push({view:'keyboard-navigation',width,pass:true});
 });

 /* DIE PLATTFORM: Quant verlinkt in seiner Leiste nur eigene Bereiche;
    die anderen Produkte bleiben ueber den gemeinsamen Plattform-Kopf
    erreichbar. Ohne die zweite Haelfte koennte man die Wege einfach kappen
    und diese Pruefung bliebe still. */
 await versuch('platform-header',width,async()=>{
  await frisch(page,'#/','home');
  const quantLinks=await page.locator(leiste+' a').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
  if(quantLinks.length!==SOLL_BEREICHE.length)befund('platform-header',width,'die Quant-Reiter haben nicht '+SOLL_BEREICHE.length+' Bereiche: '+quantLinks.length);
  if(quantLinks.some(h=>!h||!(h.startsWith('/quant/#/')||h==='/quant/labor/')))befund('platform-header',width,'die Quant-Navigation fuehrt aus Quant heraus: '+quantLinks.join(', '));
  const kopf=await page.locator('vu-navigation a').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
  // Owner 29.11.2026: Budget, Guide, Dashboard, Macro und ETF stehen nicht mehr im Menue (Status RETIRED).
  // Owner 31.12.2026: Kacheln fuehren auf die Titelseite des Bereichs (/willkommen/bereich/#/<id>); beide Wege zaehlen.
  for(const path of ['/discover/','/news/','/hedgefonds/','/analysten/','/insights/','/academy/','/screener/'])
   if(!kopf.some(h=>h&&(h.startsWith(path)||h==='/willkommen/bereich/#'+path.slice(0,-1))))befund('platform-header',width,'der Plattform-Kopf fuehrt nicht mehr zu '+path);
  checks.push({view:'platform-header',width,pass:true});
 });
 if(errors.length)befund('console',width,errors.slice(0,5).join(' / '));
 await page.close();}

 // Test-only relay fixture exercises the production UI without contacting a provider.
 //
 // Der Chart abonniert den Live-Strom jetzt selbst (ein Chart, derselbe Hub
 // wie Discover); einen Start-Knopf gibt es nicht mehr. Geprueft wird: eine
 // Verbindung, nur zum eigenen Relay, nur fuer diesen Titel, und sie wird
 // beim Verlassen der Seite freigegeben. Ein Kursangebot (QUOTE) und ein
 // unbestimmtes Ereignis bewegen den gezeigten Kurs nie. Dass ein
 // bestaetigter Trade ihn bewegt, laesst sich mit den ausgelieferten Daten
 // nicht zeigen: der letzte veroeffentlichte Tagesverlauf ist abgeschlossen
 // (regularComplete), und ein abgeschlossener Tag bleibt zu Recht stehen.
 for(const width of [1440,390]){await versuch('relay-fixture',width,async()=>{
  const live=await browser.newPage({viewport:{width,height:1000}});
  await live.addInitScript(()=>{
   const NativeDate=Date,fixed=NativeDate.parse('2026-09-18T15:00:00Z');window.Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};
   window.__relayTest={opens:0,urls:[],sent:[],closed:0};
   window.WebSocket=class{constructor(url){window.__relayTest.urls.push(String(url));window.__relayTest.opens++;window.__relayTest.socket=this;setTimeout(()=>this.onopen?.({}),0);}send(value){window.__relayTest.sent.push(JSON.parse(value));}close(){window.__relayTest.closed++;}};
  });
  await live.goto(Q+'#/aktie/TSLA');await bereit(live,'aktie');await live.waitForTimeout(3200);
  const t=await live.evaluate(()=>({opens:__relayTest.opens,urls:__relayTest.urls,sent:__relayTest.sent}));
  if(t.opens>1)befund('relay-fixture',width,t.opens+' Live-Verbindungen fuer eine Seite');
  if(t.urls.some(u=>u!=='wss://live.visionuniverse.de/live'))befund('relay-fixture',width,'unexpected relay: '+t.urls.join(', '));
  const fremdeTitel=t.sent.flatMap(m=>m.symbols||[]).filter(x=>x!=='TSLA');
  if(fremdeTitel.length)befund('relay-fixture',width,'abonniert fremde Titel: '+fremdeTitel.join(','));
  if(t.opens){
   const kurs=async()=>live.evaluate(()=>[document.querySelector('.qc-price').textContent,document.querySelector('.qx-quote b').textContent].join('|'));
   const vorher=await kurs();
   const send=(type,price)=>live.evaluate(([type,price])=>__relayTest.socket.onmessage({data:JSON.stringify({op:'u',schemaVersion:'vu-live-update-1.1.0',v:[['TSLA',price,Date.now(),price,price,price,price,Date.now()-1000]],semantics:[{priceType:type,messageForm:'iexTyped',candlePriceType:'REALTIME_REFERENCE'}]})}),[type,price]);
   await send('QUOTE',9999);await live.waitForTimeout(300);
   if(await kurs()!==vorher)befund('relay-fixture',width,'quote moved price');
   await send('UNSPECIFIED',9999);await live.waitForTimeout(300);
   if(await kurs()!==vorher)befund('relay-fixture',width,'untyped event moved price');
  }
  if(await live.evaluate(()=>document.documentElement.scrollWidth>innerWidth))befund('relay-fixture',width,'live stock overflow');
  await live.screenshot({path:out+'/live-relay-test-fixture-'+width+'.png',fullPage:true});
  /* Wer die Seite verlaesst, gibt die Verbindung frei. */
  await live.evaluate(()=>{location.hash='#/';});await bereit(live,'home');await live.waitForTimeout(300);
  const nach=await live.evaluate(()=>({opens:__relayTest.opens,closed:__relayTest.closed,sent:__relayTest.sent}));
  const abgemeldet=nach.sent.some(m=>/unsub/i.test(m.op||''));
  if(nach.opens&&nach.closed<nach.opens&&!abgemeldet)befund('relay-fixture',width,'subscription not released');
  checks.push({view:'trade-only-relay-test-fixture',width,pass:true,productionDataClaim:false,relayOpens:nach.opens,relayClosed:nach.closed});await live.close();
 });}

 /* 768 PX: DIE LEISTE IST DA UND VOLLSTAENDIG - es gibt genau eine, damit
    nicht zwei dieselben Ziele zeigen (Discovers v2-dock). */
 const tablet=await browser.newPage({viewport:{width:768,height:1024},deviceScaleFactor:1});
 for(const [view,hash] of [['home','#/'],['vergleich','#/vergleich/NVDA,MSFT'],['methodik','#/methodik'],['aktie-nvda','#/aktie/NVDA']]){await versuch(view,768,async()=>{
  await frisch(tablet,hash);
  if(await tablet.evaluate(()=>document.documentElement.scrollWidth>innerWidth))befund(view,768,'tablet overflow');
  const nav=tablet.locator('#vu-dock nav');
  if(!await nav.isVisible()||await nav.locator('a').count()!==4||await nav.locator('button').count()!==1)befund(view,768,'tablet navigation incomplete');
  if(await tablet.locator('nav.qx-nav, nav.qx-tabbar, nav.v2-dock').count()!==0)befund(view,768,'zwei Navigationen auf 768 px');
  await tablet.screenshot({path:out+'/'+view+'-768.png',fullPage:true});checks.push({view,width:768,pass:true});
 });}
 await tablet.close();

 await writeFile(out+'/results.json',JSON.stringify({checks,findings},null,2));await writeFile(out+'/performance.json',JSON.stringify({environment:'GitHub Actions local static server; not production performance',samples:performanceSamples},null,2));console.log(JSON.stringify({passed:checks.length,findings:findings.length,output:out}));
 await writeFile(out+'/resource-budgets.json',JSON.stringify({scope:'Decoded subresource bytes and request count; not production latency',results:resourceBudgets},null,2));
 console.log(JSON.stringify({resourceBudgetChecks:resourceBudgets.length,resourceBudgets:resourceBudgets.map(r=>({view:r.view,width:r.width,decodedBytes:r.decodedBytes,requests:r.requests,pass:r.pass}))}));
 const violations=accessibility.flatMap(r=>r.violations.map(v=>({view:r.view,width:r.width,id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
 console.log(JSON.stringify({accessibilityPages:accessibility.length,violations}));
 if(findings.length)throw Error(findings.length+' QA findings; see results.json');
 if(resourceBudgets.length!==8||resourceBudgets.some(r=>!r.pass))throw Error('Resource budget gate failed; see resource-budgets.json');
 if(violations.length)throw Error('Automated accessibility gate failed; see accessibility.json');
}finally{await browser.close();await new Promise(r=>server.close(r));}
