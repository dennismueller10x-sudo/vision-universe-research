// Release packaging only. Canonical sources and R2 objects are never modified.
import {readFile,writeFile,mkdir,copyFile,lstat} from 'node:fs/promises';
import {resolve,dirname,sep,join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {writeStockHeadViews} from './stock-head-view.mjs';
import {compactLogoIndex} from './logo-index-min.mjs';
import {writeManifest} from './release-manifest.mjs';
import {readQuantHomeRegime} from './quant-home-preview.mjs';
import {onAllowlist,measurePackage,assessSize} from './delivery-allowlist.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),Master=require('../../quant/engines/company-master.js'),History=require('../../quant/api/fundamentals-contract.js'),FactorProjection=require('../../quant/engines/factor-product-projection.js');
/* Kopf der Quant-Startseite fuer den Fruehstart (quant/app/stock-boot.js). Quelle ist pages.js#home (geschuetzt, nur gelesen).
   Der Kopf darf mit nWordHtml() zusammengesetzt sein (Zahlwort der Eigenschaften, 21.11.2026 repariert: die alte Suche nach einem
   reinen String fand ihn nicht mehr, der Fruehstart lief im Release nicht). Das Zahlwort steht vorlaeufig als Standard im Platzhalter
   <span data-nword>; refreshProfileWords() in pages.js setzt den Wert, sobald die Daten da sind. Unbekannte Bausteine: kein Kopf (null). */
export const QUANT_INTRO_NWORD_DEFAULT='sieben';
export function quantHomeIntro(pagesSource){
 const m=String(pagesSource||'').match(/page\.append\(frag\('(<header class="qv3-intro">[\s\S]*?<\/header>)'\)\);/);
 if(!m)return null;
 const html=m[1].replace(/' \+ nWordHtml\(\) \+ '/g,'<span data-nword>'+QUANT_INTRO_NWORD_DEFAULT+'</span>');
 return /'|\+|\(\)/.test(html.replace(/<[^>]*>/g,''))?null:html;
}
/* Ladezeit-Monitor 28.12.2026 (LCP Quant-Start 4428 ms nach #3292 „Schrift und Dichte mobil“): seit der kleineren Schrift ist die
   vorgezeichnete Marktlage nicht mehr das groesste Element im ersten Bild; die leere Kachel „Deine Faktor-Landkarte“ kam erst mit dem
   Buendel (~4,4 s). Fuer den Fruehstart (quant/app/stock-boot.js) stehen deshalb auch der Rahmen „Heute im Markt“ (Titel, Platz der
   drei Kacheln) und - nur bei leerer Merkliste - die Kachel der Landkarte schon im ersten Bild. Quelle ist wieder pages.js#home
   (geschuetzt, nur gelesen) und ui.js (Speicherschluessel, Adressen); qpSh() wird nachgebaut und im Test gegen pages.js geprueft.
   Unbekannte Bausteine: null (dann bleibt es beim bisherigen Platzhalter). */
const homeSh=(title,more,href)=>'<div class="qp-sh"><h2>'+title+'</h2>'+(more?'<a class="qp-more" href="'+href+'"><span>'+more+' ›</span></a>':'')+'</div>';
export function quantHomeRest(pagesSource,uiSource){
 const pages=String(pagesSource||''),ui=String(uiSource||'');
 const keys=ui.match(/var WATCH_KEY = "([a-z0-9.\-]+)", LEGACY_WATCH_KEY = "([a-z0-9.\-]+)"/),stocks=ui.match(/stocks: function \(\) \{ return "(#\/[a-z]+)"; \}/),
  method=/method: function \(topic\) \{ return "#\/methodik" \+ \(topic \? "\/" \+ topic : ""\); \}/.test(ui);
 const today=/todayHost\.replaceChildren\(frag\(qpSh\("Heute im Markt", typeof total === "number"/.test(pages),
  map=pages.match(/\} else mapHost\.replaceChildren\(frag\(qpSh\("Deine Faktor-Landkarte", "Erklärung", X\.routes\.method\("faktoren"\)\) \+ '(<div class="qp-px"><a class="qp-tile qp-tap qp-empty" href="' \+ qpEsc\(X\.routes\.stocks\(\)\) \+ '">[\s\S]*?<\/a><\/div>)'\)\);/);
 if(!keys||!stocks||!method||!today||!map)return null;
 const tile=map[1].replace(`' + qpEsc(X.routes.stocks()) + '`,stocks[1]);
 if(/'|\+|\(\)/.test(tile.replace(/<[^>]*>/g,'')))return null;
 return {keys:[keys[1],keys[2]],today:homeSh('Heute im Markt')+'<div class="qp-px qp-today" aria-hidden="true">'+'<span class="qp-tile qp-stat qp-boot-stat"></span>'.repeat(3)+'</div>',
  map:homeSh('Deine Faktor-Landkarte','Erklärung','#/methodik/faktoren')+tile};
}
export const SEC_BUDGET=8*1024*1024;
const fields=(x,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x||{},k)).map(k=>[k,x[k]]));
export function projectInspector(source){
 if(!source?.cik||!Array.isArray(source.rows)||source.policy!=='latest_known')throw Error('INVALID_INSPECTOR_SOURCE');
 return {...fields(source,['cik','generated_at_utc','versions','policy','as_of','scope','quality_summary','quality_errors']),
  profile:fields(source.profile,['cik','name','tickers','sic']),
  rows:source.rows.map(row=>fields(row,['metric','fiscal_year','fiscal_period','value','unit','period_start','period_end','available','available_from','filed','form','accession','concept','source','transformation','quality','flags','reason']))};
}
export function projectQuarterly(source){
 if(source?.schema!=='vu-consumer-fundamentals-1.0.0'||source.dataSource?.isMock!==false||source.dataSource?.provider!=='sec_edgar'||source.policy!=='as_of_latest'||!/^\d{10}$/.test(source.cik)||source.versions?.normalization_schema!=='1.0.0'||JSON.stringify(source.columns)!==JSON.stringify(['fy','fp','end','v','filed','accn','derived']))throw Error('INVALID_QUARTERLY_SOURCE');
 const ids=new Set(History.metrics.map(m=>m.id)),quarterly=Object.fromEntries(Object.entries(source.quarterly||{}).filter(([id,rows])=>ids.has(id)&&Array.isArray(rows)&&rows.length));
 if(!Object.keys(quarterly).length)return null;
 const unavailableMetrics={};
 for(const [metric,rows] of Object.entries(quarterly)){const checked=History.validateQuarterlyFacts(rows,{asOf:source.asOf,unit:source.units?.[metric]});if(checked.state!=='AVAILABLE'){unavailableMetrics[metric]='INVALID_FACT_EVIDENCE';delete quarterly[metric];}}
 return {...fields(source,['generatedAtUtc','versions','dataSource','cik','asOf','policy','availability','columns']),schema:'vu-quant-quarterly-1.0.0',sourceSchema:source.schema,
  semantics:{quarterly:source.semantics?.quarterly},units:Object.fromEntries(Object.entries(source.units||{}).filter(([id])=>Object.hasOwn(quarterly,id))),quarterly,unavailableMetrics};
}
export const FACTOR_PROJECTION_BUDGET=4*1024*1024,FACTOR_SHARD_BUDGET=256*1024,CAPABILITY_SHARD_BUDGET=64*1024;
/* Je Master.shardKey die unveraenderten Mitgliedsobjekte der
   Kapazitaetsdatei, in ihrer Reihenfolge, mit den Kopffeldern
   (product-services.js#memberFor). Kein zweiter Schluessel (ADR-001). */
export function capabilityShards(capability){
 if(!capability||!Array.isArray(capability.members))throw Error('INVALID_CAPABILITY_SOURCE');
 const out={};
 for(const member of capability.members){
  if(!member||typeof member.s!=='string')continue;
  const key=Master.shardKey(member.s);
  if(!out[key]){out[key]={};for(const h of Object.keys(capability))if(h!=='members')out[key][h]=capability[h];out[key].shard=key;out[key].members=[];}
  out[key].members.push(member);
 }
 return out;
}
/* AUSLIEFERUNGSANSICHTEN FUER DIE AKTIENSEITE (Payload-Audit 12.10.2026, Teil 2).
   Der Release schreibt aus denselben Quelldateien kleinere Ausschnitte; die
   Quelldateien und ihre Erzeuger bleiben unberuehrt, und jeder Ausschnitt
   traegt die Quellobjekte UNVERAENDERT (Beleg: quant/tests/stock-page-payload.test.mjs).
   Fehlt ein Ausschnitt (lokal, aelterer Stand), liest die Seite wie bisher
   die volle Datei. */

/* Technische Auswertung: ein Scherben (zwei Zeichen, im Mittel 15 Titel,
   bis 1 MB) je Aufruf, gebraucht wird ein Titel. Je Ticker ein Dokument im
   Aufbau des Scherbens - Kopffelder, `instruments` und `unavailable` auf
   diesen Titel beschnitten -, damit der Leser (materializedTechnical,
   technicalUnavailability) dieselben Pruefungen durchlaeuft. */
export const LANDING_WWW='https://www.visionuniverse.de/';
export const TECHNICAL_TICKER_DIR='quant/data/product/technical-signals-v1/by-ticker/';
export const TECHNICAL_SHARD_PATH=/^quant\/data\/product\/technical-signals-v1\/[A-Z0-9._-]{2}\.json\.gz$/;
export function technicalTickerDocs(shard){
 if(!shard||typeof shard.shard!=='string'||!shard.instruments||typeof shard.instruments!=='object')throw Error('INVALID_TECHNICAL_SHARD');
 const head={};for(const k of Object.keys(shard))if(k!=='instruments'&&k!=='unavailable')head[k]=shard[k];
 const hasUnavailable=Object.hasOwn(shard,'unavailable'),unavailable=shard.unavailable||{};
 const out={};
 for(const ticker of new Set([...Object.keys(shard.instruments),...Object.keys(unavailable)])){
  /* Was der Leser nie anfragt (getTechnicalIntelligence prueft dieselbe Form), wird nicht ausgeliefert. */
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))continue;
  const doc={...head,instruments:Object.hasOwn(shard.instruments,ticker)?{[ticker]:shard.instruments[ticker]}:{}};
  if(hasUnavailable)doc.unavailable=Object.hasOwn(unavailable,ticker)?{[ticker]:unavailable[ticker]}:{};
  out[ticker]=doc;
 }
 return out;
}
/* Verzeichnis der Liste (universe-list-v1.json.gz, 126 KB gzip): die
   Aktienseite braucht den Eintrag EINES Titels (mitVerzeichnis), die
   Namenslisten (Start, Aktien, Screener, Strategien, Radar) nur Name, Art
   und Zahl der Gattungen. Je Master.shardKey die unveraenderten Eintraege;
   daneben eine Namensansicht mit s, n, t, il. */
export const UNIVERSE_SHARD_DIR='quant/data/product/universe-list-shards/';
export const UNIVERSE_NAMES_PATH='quant/data/product/universe-names-v1.json.gz';
export const UNIVERSE_NAMES_SCHEMA='universe-names-1.0.0';
export function universeListViews(list){
 if(!list||!Array.isArray(list.entries)||typeof list.schemaVersion!=='string')throw Error('INVALID_UNIVERSE_LIST_SOURCE');
 const head={};for(const k of Object.keys(list))if(k!=='entries')head[k]=list[k];
 const shards={},names=[];
 for(const entry of list.entries){
  if(!entry||typeof entry.s!=='string')continue;
  const key=Master.shardKey(entry.s);
  if(!shards[key])shards[key]={...head,shard:key,entries:[]};
  shards[key].entries.push(entry);
  const slim={s:entry.s};for(const k of ['n','t','il'])if(Object.hasOwn(entry,k))slim[k]=entry[k];
  names.push(slim);
 }
 return {shards,names:{schemaVersion:UNIVERSE_NAMES_SCHEMA,sourceSchemaVersion:list.schemaVersion,generatedAt:list.generatedAt,entries:names}};
}
/* Kursverlauf der Aktienseite fuer die Titel mit voller Historie
   (golden-preview/daily/<id>.json, rund 1 MB, 176 KB gzip): die Seite liest je Kerze
   Datum, Schluss und Splitfaktor (product-services.js#getStockIntelligence).
   Kopffelder unveraendert, Kerzen auf diese drei Felder beschnitten. Die
   volle Datei bleibt daneben (Signale, Erzeuger, Technical Intelligence). */
export const GOLDEN_CHART_VIEW='golden-chart-view-1.0.0';
export const GOLDEN_FILE=/^quant\/data\/market\/golden-preview\/daily\/ref_[A-Za-z0-9_-]+\.json$/;
export function goldenChartView(payload){
 if(!payload||!Array.isArray(payload.bars)||typeof payload.securityId!=='string')throw Error('INVALID_GOLDEN_SOURCE');
 const view={};for(const k of Object.keys(payload))if(k!=='bars')view[k]=payload[k];
 view.chartView=GOLDEN_CHART_VIEW;
 view.bars=payload.bars.map(b=>{const o={};for(const k of ['date','close','splitFactor'])if(b&&Object.hasOwn(b,k))o[k]=b[k];return o;});
 return view;
}
/* PAKETE JE ANSICHT (Performance, 25.10.2026). Code, den nur EINE Ansicht von Quant ausfuehrt, steht nicht im Buendel,
   das jede Ansicht laedt - die Startseite trug ihn sonst mit (Ressourcen-Budget home: 1.819.983 von 1.820.000 Bytes).
   Je Paket die unveraenderten Quelldateien in der Reihenfolge von quant/index.html; quant/app/app.js laedt das Paket der
   Route (globalThis.VUQuantPacks, ueber loadScript mit Versionsmarke und Release-Waechter). Lokal und im Repository stehen
   die Skripte weiter einzeln in der Seite, dann gibt es kein Paket. Das Paket der Aktienseite beginnt mit dem FX-Paket:
   die Seite laedt eine Datei statt zwei (Anfrage-Budget stock). Aufgenommen wird nur, was keine andere Ansicht, kein
   Nachlade-Skript (Chartbild, Evidenz, Backtesting) und kein Gast (Elliott) braucht - quant/tests/release-packs.test.mjs.
   Nicht hier: assets/stock-navigator.js und quant/engines/technical/ti/explain.js (Chartbild), company-intelligence/**
   (die Auslieferung von Company Intelligence schreibt in das Buendel), Engines, die die Produkt-API beim Laden bindet. */
export const QUANT_HEAD=Object.freeze(['core/identity.js','core/stock-context.js','assets/stock-navigator.js','core/session-quote.js','quant/app/stock-boot.js']);
export const QUANT_PACKS=Object.freeze({
 stock:Object.freeze(['quant/engines/series-sampling.js','quant/api/live-relay-client.js','quant/engines/journey-shape.js',
  'discover/ui/live-hub.js','discover/ui/microchart.js','assets/vu-chart.js','quant/app/chart.js','quant/app/page-stock.js']),
 tools:Object.freeze(['quant/ui/charts.js','quant/ui/technical-chart.js','quant/app/page-tools.js']),
 method:Object.freeze(['quant/app/page-method.js'])
});
export function permitted(path){
 if(path.split('/').some(p=>p.startsWith('.'))&&path!=='.nojekyll')return false;
 if(/^brand-media\//.test(path))return false; // unveroeffentlichte Markenmedien: nie ausliefern
 if(/^workers\/[^/]+\/data\//.test(path))return false; // Daten eines Workers (z. B. interne Backtest-Vorschau): nur der Worker liefert sie, geschuetzt
 // Server-/Worker-Quellen, Datenbank-Migrationen (RLS), Agentenregeln: kein Browser braucht sie, die Seite muss sie nicht veroeffentlichen (Sicherheitspruefung 22.11.2026).
 if(/^(workers|worker|worker-waker|supabase|server)\//.test(path)||/^(CLAUDE|AGENTS)\.md$/.test(path))return false;
 if(/^app\//.test(path))return false; // native App-Huelle (ADR-007): eigenes Projekt, nicht Teil der Web-Auslieferung
 if(/^(scripts|docs|providers)\//.test(path)||/\/(tests|fixtures)\//.test(path)||/\.test\.(m?js|py)$/.test(path))return false;
 if(/^quant\/data\/(sec|fundamentals)\//.test(path))return false;
 // Synthetisches Modelluniversum: Generator und Provider dienen nur den Engine-Tests, keine Seite laedt sie.
 if(/^quant\/engines\/mock-(generator|provider)\.js$/.test(path))return false;
 if(/^(README\.md|VISION_UNIVERSE_QUANT_AI_PROJECT_MASTER\.md)$/.test(path))return false;
 // Positivliste (Owner 29.11.2026, scripts/vu2/delivery-allowlist.json): nach den Verboten oben wird nur ausgeliefert, was ausdruecklich erlaubt ist -
 // Wurzeldateien, Verzeichnisse der Module und Seiten (core/registry/modules.json), gemeinsame Verzeichnisse; ohne die dort genannten internen Dateien.
 return onAllowlist(path);
}
// Rebuild only delivery code against an existing data snapshot (mobile comparisons).
export async function writeQuantCode({root,output,paths,stockPreload=true}){
 root=resolve(root);output=resolve(output);
 if(output===root||output.startsWith(root+sep)||root.startsWith(output+sep))throw Error('OUTPUT_MUST_BE_OUTSIDE_SOURCE');
 paths=paths||execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean);
 // Concatenate classic scripts in their existing document order. Original
 // modules remain available to every other workspace, including Discover.
 // The canonical Quant product lives at /quant/ (quant/index.html).
 // packs: {Name: [Pfade]} - diese Skripte gehen nicht ins Buendel, sondern in quant/app/pack-<Name>.js (QUANT_PACKS);
 // lead: was einem Paket vorangeht (FX-Paket der Aktienseite). Ein Paket ohne eines seiner Skripte in der Seite entfaellt.
 async function bundlePage(page,bundlePath,tail='',packs={},lead={}){
  const html=await readFile(resolve(root,page),'utf8');
  const tags=[...html.matchAll(/<script src="([^"]+)"><\/script>/g)];
  // Attributlose Inline-Skripte (Farbschema vor dem ersten Zeichnen setzen,
  // Navigation synchronisieren) bleiben an ihrer Stelle; gebuendelt werden
  // nur die externen klassischen Skripte. Alles andere bleibt unzulaessig.
  const inline=(html.match(/<script>(?:(?!<\/script>)[\s\S])*<\/script>/g)||[]).length;
  if(!tags.length||tags.length+inline!==(html.match(/<script\b/g)||[]).length)throw Error('UNSUPPORTED_SCRIPT_TAG');
  const dir=page.slice(0,page.lastIndexOf('/')+1),chunks=[],linked=tags.map(t=>t[1].startsWith('/')?t[1].slice(1):dir+t[1]);
  const packOf={};for(const [name,list] of Object.entries(packs))if(list.every(p=>linked.includes(p)))for(const p of list)packOf[p]=name;
  const headEnabled=QUANT_HEAD.every(p=>linked.includes(p)),headChunks=[],packChunks={};
  for(const p of linked){
   if(!paths.includes(p)||!permitted(p))throw Error('INVALID_BUNDLE_INPUT');
   const chunk='/* '+p+' */\n'+await readFile(resolve(root,p),'utf8');
   if(headEnabled&&QUANT_HEAD.includes(p))headChunks.push(chunk);
   else if(headEnabled&&p==='assets/site-navigation.js')continue;
   else if(packOf[p])(packChunks[packOf[p]]||=(lead[packOf[p]]?[lead[packOf[p]]]:[])).push(chunk);else chunks.push(chunk);
  }
  let headSrc=null;
  if(headEnabled){
   headChunks.unshift('globalThis.VUQuantHeadDeliveryEnabled=true;');
   const homeSource=await readFile(resolve(root,'quant/app/pages.js'),'utf8').catch(()=>''),intro=quantHomeIntro(homeSource);
   if(intro)headChunks.unshift('globalThis.VUQuantHomeIntro='+JSON.stringify(intro)+';');
   const homeRegime=intro?await readQuantHomeRegime(root):null;
   if(homeRegime)headChunks.unshift('globalThis.VUQuantHomeRegime='+JSON.stringify(homeRegime)+';');
   const homeRest=homeRegime?quantHomeRest(homeSource,await readFile(resolve(root,'quant/app/ui.js'),'utf8').catch(()=>'')):null;
   if(homeRest)headChunks.unshift('globalThis.VUQuantHomeRest='+JSON.stringify(homeRest)+';');
   const text=headChunks.join('\n;\n');headSrc='/quant/head-bundle.js';await writeFile(resolve(output,headSrc.slice(1)),text);chunks.push('/* early-head '+createHash('sha256').update(text).digest('hex')+' */');}
  const packed={};
  for(const [name,list] of Object.entries(packChunks)){
   const text=list.join('\n;\n'),src='/quant/app/pack-'+name+'.js';
   await writeFile(resolve(output,src.slice(1)),text);
   packed[name]={src,v:createHash('sha256').update(text).digest('hex').slice(0,16)};
  }
  /* Die Marke jedes Pakets steht im Buendel: aendert sich ein Paket, aendert sich die Versionsmarke des Buendels mit. */
  if(Object.keys(packed).length)chunks.push('globalThis.VUQuantPacks='+JSON.stringify(packed)+';');
  if(tail)chunks.push(tail);
  const bundle=chunks.join('\n;\n'),bundleVersion=createHash('sha256').update(bundle).digest('hex').slice(0,16);
  await writeFile(resolve(output,bundlePath),bundle);
  let bundled=html;for(const tag of tags)bundled=bundled.replace(tag[0],'');
  if(packed.stock&&stockPreload){
   // Preload the route's existing pack and CSS without executing dependencies
   // out of order. Use precisely the cache key loadScript/the release guard use.
   // Ladezeit 11.12.2026: Das Aktienpaket (~125 KB) startet erst, wenn stock.css geladen ist (spaetestens nach 1,5 s). Der Kurs im Kopf
   // (LCP, quant/app/stock-boot.js) wartet auf stock.css; das Paket braucht erst das Buendel (~4,8 s). Vorher teilten sich beide die Leitung.
   const warm='<link rel="preload" as="style" href="/quant/app/stock.css" media="not all" data-vu-stock-style><script>(function(){if(!/^#\\/aktie\\/[A-Z0-9.-]{1,12}(?:$|\\?)/i.test(location.hash))return;var m=document.querySelector(\'meta[name="vu-release"]\'),id=m&&m.getAttribute("content"),product=m&&m.getAttribute("data-product");if(!/^[0-9a-f]{8,64}$/.test(id||"")||!/^[a-z0-9-]{1,32}$/.test(product||""))id=null;var v=id||'+JSON.stringify(bundleVersion)+';var css=document.querySelector("link[data-vu-stock-style]"),done=false;function pack(){if(done)return;done=true;[["script",'+JSON.stringify(packed.stock.src)+'+"?v="+v]].forEach(function(x){var l=document.createElement("link");l.rel="preload";l.as=x[0];l.fetchPriority=x[0]==="script"?"low":"high";l.href=x[1];document.head.appendChild(l)})}if(css&&css.addEventListener){css.addEventListener("load",pack);css.addEventListener("error",pack);setTimeout(pack,1500);css.media="all"}else{if(css)css.media="all";pack()}})();</script>';
   bundled=bundled.replace('</head>',warm+'</head>');
  }
  if(headSrc){
   // Critical C04/C05 styles and head code avoid additional blocking round trips.
   // Preserve the existing style position/order and the exact classic scripts.
   if(paths.includes('assets/stock-navigator.css'))bundled=bundled.replace('<link rel="stylesheet" href="/assets/stock-navigator.css">','<style data-vu-quant-head>'+await readFile(resolve(root,'assets/stock-navigator.css'),'utf8')+'</style>');
   const escapeScript=text=>text.replace(/<\/script/gi,'<\\/script');
   const nav=escapeScript(await readFile(resolve(root,'assets/site-navigation.js'),'utf8')),head=escapeScript(await readFile(resolve(output,headSrc.slice(1)),'utf8'));
   bundled=bundled.replace('</head>','<link rel="preload" as="script" href="/'+bundlePath+'?v='+bundleVersion+'"><script>'+nav+'</script><script data-vu-quant-head>'+head+'</script></head>');
  }
  bundled=bundled.replace('</body>','<script src="/'+bundlePath+'?v='+bundleVersion+'"></script></body>');
  await writeFile(resolve(output,page),bundled);
  return bundleVersion;
 }
 /* FX-Paket der Quant-Aktienseite (Chartstandard, docs/charts/CHART_STANDARD.md): der
    Chartstandard, die FX-Schicht, soweit sie nicht im Buendel steht, die Lizenzkonfiguration
    und die EZB-Reihe EUR/USD in EINER Datei, nachgeladen nur auf der Aktienseite. Einzeln
    waeren es elf Abrufe; die Startseite traegt nichts davon (ihr Byte-Budget). Alles aus
    den unveraenderten Quelldateien dieses Commits, keine zweite Fassung im Repository. */
 const quantHtml=await readFile(resolve(root,'quant/index.html'),'utf8');
 const FX_PACK=['core/chart-standard.js'].concat(['fx-provider-registry','fx-rates','fx-freshness','currency-registry','currency-class',
  'currency-engine','money-format','currency-preference','currency-contract','bootstrap','currency-switch'].map(n=>'quant/engines/fx/'+n+'.js'))
  .filter(p=>!quantHtml.includes('src="/'+p+'"'));
 const FX_DATA=['quant/config/fx-license.json','quant/data/market/fx/ecb/EURUSD.json'];
 // Fehlt eine Quelle (z. B. ein Ausschnitt in Tests), kein Paket: die Seite laedt die Schicht dann einzeln.
 const withPack=FX_PACK.concat(FX_DATA).every(p=>paths.includes(p)&&permitted(p));
 const packChunks=[];
 if(withPack)for(const p of FX_PACK)packChunks.push('/* '+p+' */\n'+await readFile(resolve(root,p),'utf8'));
 const packData=!withPack?null:{license:JSON.parse(await readFile(resolve(root,'quant/config/fx-license.json'),'utf8')),
  series:[JSON.parse(await readFile(resolve(root,'quant/data/market/fx/ecb/EURUSD.json'),'utf8'))]};
 let packTail='',fxLead=null;
 if(withPack){
  packChunks.push('(function(g){var F=g.VUFx=g.VUFx||{};F.PACK='+JSON.stringify(packData)+';})(typeof globalThis!=="undefined"?globalThis:this);');
  const pack=packChunks.join('\n;\n'),packVersion=createHash('sha256').update(pack).digest('hex').slice(0,16);
  await writeFile(resolve(output,'quant/fx-pack.js'),pack);
  packTail='globalThis.VUFxPack="/quant/fx-pack.js?v='+packVersion+'";';
  fxLead=pack;
 }
 const quantBundle=await bundlePage('quant/index.html','quant/release-bundle.js',packTail,QUANT_PACKS,fxLead?{stock:fxLead}:{});
 return quantBundle;
}
/* Datenzweig-Dateien, die es in main noch nicht gibt (z. B. quant/data/market/fx/ecb/EURUSD.recent.json): scripts/ci/seed-data-branch.sh legt
   sie in den Arbeitsbaum und traegt sie in .git/info/exclude ein (seed-hide.mjs, Block "# Datenzweig (seed-data-branch.sh)"). git ls-files
   kennt sie nicht; ohne diese Liste fehlten sie in jedem Release-Bau der Produkt-CI, waehrend pages-release.yml sie nach dem Bau ueberlagert
   (CI #2862, 12.12.2026: 404 auf EURUSD.recent.json, die index.json aus dem Datenzweig nennt). Nur Dateien, die da sind; danach gilt die
   Auslieferungsliste wie fuer jede andere Datei. */
export function seededPaths(root){
 let ex;try{ex=resolve(root,execFileSync('git',['rev-parse','--git-path','info/exclude'],{cwd:root,encoding:'utf8'}).trim());}catch{return [];}
 if(!existsSync(ex))return [];
 const out=[];let inBlock=false;
 for(const line of readFileSync(ex,'utf8').split('\n')){
  if(line.trim()==='# Datenzweig (seed-data-branch.sh)'){inBlock=true;continue;}
  if(!line.trim()||line.startsWith('#')){inBlock=false;continue;}
  if(inBlock&&line.startsWith('/')){const p=line.slice(1);if(!p.includes('..')&&existsSync(resolve(root,p)))out.push(p);}
 }
 return out;
}
export async function buildRelease({root,output}){
 root=resolve(root);output=resolve(output);
 if(output===root||root.startsWith(output+sep)||output.startsWith(root+sep))throw Error('OUTPUT_MUST_BE_OUTSIDE_SOURCE');
 const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean);
 const known=new Set(tracked),paths=tracked.concat(seededPaths(root).filter(p=>!known.has(p)));
 const emitted=[];await mkdir(output,{recursive:true});
 // Refuse reuse: stale files must not survive a release projection.
 const {readdir}=await import('node:fs/promises');if((await readdir(output)).length)throw Error('OUTPUT_NOT_EMPTY');
 /* Die Scherben der technischen Auswertung werden durch Ausschnitte je Ticker ersetzt (gleiche Datenmenge, ein Titel je Abruf). */
 const technicalShards=paths.filter(p=>TECHNICAL_SHARD_PATH.test(p));
 const replaced=new Set(technicalShards);
 for(const p of paths.filter(p=>permitted(p)&&!replaced.has(p))){const from=resolve(root,p);if(!(await lstat(from)).isFile())throw Error('NON_FILE_INPUT');await mkdir(dirname(resolve(output,p)),{recursive:true});await copyFile(from,resolve(output,p));}
 async function json(path,value){const bytes=Buffer.from(JSON.stringify(value));await mkdir(dirname(resolve(output,path)),{recursive:true});await writeFile(resolve(output,path),bytes);emitted.push({path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
 const load=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
 /* Produktprojektion der Faktordatei (factor-product-projection.js): die
    Quant-Ansichten laden 3,4 statt 19,2 MB. Die volle Datei bleibt daneben. */
 /* Eigener Schreibweg mit eigenem Budget: das SEC-Auslieferungsbudget unten
    gilt den SEC-Projektionen und bleibt unveraendert. */
 if(paths.includes('quant/data/market/factors/factors-FULL_UNIVERSE.json')){
  const projected=FactorProjection.project(await load('quant/data/market/factors/factors-FULL_UNIVERSE.json'));
  const bytes=Buffer.from(JSON.stringify(projected));
  if(bytes.length>FACTOR_PROJECTION_BUDGET)throw Error('FACTOR_PROJECTION_BUDGET_EXCEEDED');
  await writeFile(resolve(output,'quant/data/market/factors/factors-FULL_UNIVERSE-product.json'),bytes);
  /* Je shardKey ein kleiner Ausschnitt fuer die Aktienseite. */
  await mkdir(resolve(output,'quant/data/market/factors/product-shards'),{recursive:true});
  for(const [key,part] of Object.entries(FactorProjection.shards(projected,Master.shardKey))){
   if(!/^[A-Z0-9_]{1,2}$/.test(key))throw Error('FACTOR_SHARD_KEY_INVALID');
   const b=Buffer.from(JSON.stringify(part));if(b.length>FACTOR_SHARD_BUDGET)throw Error('FACTOR_SHARD_BUDGET_EXCEEDED');
   await writeFile(resolve(output,'quant/data/market/factors/product-shards/'+key+'.json'),b);
  }
 }
 /* Die Aktienseite braucht ein Mitglied der Kapazitaetsdatei (1,2 MB),
    nicht alle: je shardKey ein Ausschnitt. Die volle Datei bleibt daneben
    (Uebersicht, Signale). */
 if(paths.includes('quant/data/universe/market-capability.json')){
  await mkdir(resolve(output,'quant/data/universe/capability-shards'),{recursive:true});
  for(const [key,part] of Object.entries(capabilityShards(await load('quant/data/universe/market-capability.json')))){
   if(!/^[A-Z0-9_]{1,2}$/.test(key))throw Error('CAPABILITY_SHARD_KEY_INVALID');
   const b=Buffer.from(JSON.stringify(part));if(b.length>CAPABILITY_SHARD_BUDGET)throw Error('CAPABILITY_SHARD_BUDGET_EXCEEDED');
   await writeFile(resolve(output,'quant/data/universe/capability-shards/'+key+'.json'),b);
  }
 }
 /* Logo-Urheber (credits.json, 1,8 MB): die Aktienseite braucht einen Eintrag, nicht 4.200. Je shardKey ein Ausschnitt mit den
    unveraenderten Eintraegen; die volle Datei bleibt daneben (discover/ui/logos.js faellt darauf zurueck). */
 if(paths.includes('discover/logos/credits.json')){
  const src=await load('discover/logos/credits.json'),parts={};
  for(const [sym,entry] of Object.entries(src.credits||{})){const key=Master.shardKey(sym);if(!/^[A-Z0-9_]{1,2}$/.test(key))continue;(parts[key]??={version:src.version,generatedAt:src.generatedAt,shard:key,credits:{}}).credits[sym]=entry;}
  await mkdir(resolve(output,'discover/logos/credits'),{recursive:true});
  for(const [key,part] of Object.entries(parts)){const b=Buffer.from(JSON.stringify(part));if(b.length>CAPABILITY_SHARD_BUDGET*2)throw Error('CREDITS_SHARD_BUDGET_EXCEEDED');await writeFile(resolve(output,'discover/logos/credits/'+key+'.json'),b);}
 }
 /* Logo-Liste (index.json, 120 KB): Kacheln brauchen nur "hat Logo" und "dunkel". Im Release steht unter demselben Pfad die kompakte
    Form (Titelliste in t, Abweichungen vom Pfad files/<Titel>.png in x, dunkle Titel in d); die Clients (assets/vu-ui.js,
    discover/ui/logos.js) erkennen sie an t und lesen sonst die volle Form (lokal, Quelle). Ein Abruf, eine Adresse wie bisher.
    Die Seitenverhaeltnisse der breiten Fassung (nur Aktienseite) liegen in wide.min.json. */
 if(paths.includes('discover/logos/index.json')){
  const {index,wide}=compactLogoIndex(await load('discover/logos/index.json'));
  await writeFile(resolve(output,'discover/logos/index.json'),Buffer.from(JSON.stringify(index)));
  await writeFile(resolve(output,'discover/logos/wide.min.json'),Buffer.from(JSON.stringify(wide)));
 }
 /* Auslieferungsansichten der Aktienseite (siehe oben). Jeder Schritt liest
    nur Quelldateien des Repositories und schreibt nur in den Release. */
 for(const p of technicalShards){
  const shard=JSON.parse(gunzipSync(await readFile(resolve(root,p))));
  if(shard.shard!==p.slice(p.lastIndexOf('/')+1,-8))throw Error('TECHNICAL_SHARD_KEY_MISMATCH');
  for(const [ticker,doc] of Object.entries(technicalTickerDocs(shard))){
   const target=TECHNICAL_TICKER_DIR+ticker+'.json.gz';
   await mkdir(dirname(resolve(output,target)),{recursive:true});
   await writeFile(resolve(output,target),gzipSync(Buffer.from(JSON.stringify(doc)),{level:9}));
  }
 }
 /* Elliott Home (elliott-home-1.0.0): kompakte Entdeckungsansicht der veroeffentlichten Technical-Intelligence-Shards, nur in der Auslieferung
    (wie die Ausschnitte oben, nie committet). Faellt sie aus, zeigt /elliott/ den Zustand "nicht verfuegbar"; die Website bleibt ausgeliefert. */
 if(paths.includes('quant/data/technical-intelligence/v3/index.json.gz')){
  try{
   const {buildHomeFromDir,HOME_PATH}=await import('../technical/elliott-home/home.mjs');
   await mkdir(dirname(resolve(output,HOME_PATH)),{recursive:true});
   await writeFile(resolve(output,HOME_PATH),JSON.stringify(buildHomeFromDir(root)));
  }catch(e){console.warn('ELLIOTT_HOME_SKIPPED',String(e&&e.message||e).slice(0,200));}
 }
 /* Fundamental: SEC-Historie je shardKey (products/fundamental/producer/build-history.mjs), nur in der Auslieferung, eigenes Budget.
    Faellt sie aus, liest /fundamental/ wie bisher nur die Discover-Aktiendatei; die Website bleibt ausgeliefert. */
 try{
  const {writeHistory,HISTORY_DIR}=await import('../../products/fundamental/producer/build-history.mjs');
  await writeHistory({root,out:resolve(output,HISTORY_DIR),log:()=>{}});
 }catch(e){console.warn('FUNDAMENTAL_HISTORY_SKIPPED',String(e&&e.message||e).slice(0,200));}
 /* Verfuegbarkeits-Manifest des Aktien-Navigators (scripts/core/stock-availability.mjs, VU3): je shardKey ein kleiner Ausschnitt
    aus den Artefakten dieser Auslieferung, nie committet. Faellt es aus, zeigt der Navigator jedes Modul neutral als "unknown". */
 try{
  const {writeAvailability,AVAILABILITY_DIR}=await import('../core/stock-availability.mjs');
  writeAvailability({root,out:resolve(output,AVAILABILITY_DIR)});
 }catch(e){console.warn('STOCK_AVAILABILITY_SKIPPED',String(e&&e.message||e).slice(0,200));}
 /* Watchlist-Uebersicht (scripts/watchlist/build-summary.mjs): eine gemeinsame Datei fuer alle persoenlichen Watchlists, nur in der
    Auslieferung, nie committet. Faellt sie aus, zeigt /konto/watchlist/ je Abschnitt "nicht verfuegbar"; die Website bleibt ausgeliefert. */
 try{
  const {writeSummary,SUMMARY_DIR}=await import('../watchlist/build-summary.mjs');
  writeSummary({root,out:resolve(output,SUMMARY_DIR)});
  /* Watchlist-Ereignisse (Datenart watchlistEvents, ACTIVATING): Vergleich mit der zuletzt veroeffentlichten Uebersicht, die
     pages-release.yml vorher von der Seite holt (scripts/watchlist/fetch-published.mjs -> VU_WATCHLIST_PREVIOUS). Fehlt sie,
     entstehen keine Ereignisse (Erstbeobachtung); ein Fehler hier haelt die Auslieferung nicht an. */
  const prev=process.env.VU_WATCHLIST_PREVIOUS;
  if(prev&&existsSync(join(prev,'summary','meta.json'))){
   try{
    const {run:buildWatchlistEvents}=await import('../account/build-watchlist-events.mjs');
    const r=buildWatchlistEvents({before:join(prev,'summary'),after:resolve(output,SUMMARY_DIR),out:resolve(output,'core/data/watchlist-events-v1.json'),
     previousEvents:existsSync(join(prev,'events.json'))?join(prev,'events.json'):null});
    console.log('WATCHLIST_EVENTS',JSON.stringify({total:r.total,byType:r.byType}));
   }catch(e){console.warn('WATCHLIST_EVENTS_SKIPPED',String(e&&e.message||e).slice(0,200));}
  }
 }catch(e){console.warn('WATCHLIST_SUMMARY_SKIPPED',String(e&&e.message||e).slice(0,200));}
 /* Stufen der Quant-Eigenschaften im Zeitverlauf (Datenart factorMoves, products/aktie/producer/build-factor-moves.mjs): aus den
    eingefrorenen Tagesstaenden der Faktor-Historie, nur in der Auslieferung, nie committet. Faellt er aus, zeigt /aktie/ den
    Abschnitt "Stufen im Verlauf" nicht; die Website bleibt ausgeliefert. */
 try{
  const {write:writeFactorMoves,MOVES_DIR}=await import('../../products/aktie/producer/build-factor-moves.mjs');
  writeFactorMoves({root,out:resolve(output,MOVES_DIR),log:(x)=>console.log(x)});
 }catch(e){console.warn('FACTOR_MOVES_SKIPPED',String(e&&e.message||e).slice(0,200));}
 /* Welten je Aktie (Datenart worldStatus, scripts/core/build-world-status.mjs): liest nur veroeffentlichte Artefakte dieser
    Auslieferung; ein Fehler haelt die Auslieferung nicht an, die Datei fehlt dann. */
 try{
  const {run:buildWorldStatus,ARTIFACT:WORLD_STATUS}=await import('../core/build-world-status.mjs');
  const r=buildWorldStatus({root,out:resolve(output,WORLD_STATUS)});
  console.log('WORLD_STATUS',JSON.stringify({total:r.counts.total,byStrong:r.counts.byStrong}));
 }catch(e){console.warn('WORLD_STATUS_SKIPPED',String(e&&e.message||e).slice(0,200));}
 if(paths.includes('quant/data/product/universe-list-v1.json.gz')){
  const views=universeListViews(JSON.parse(gunzipSync(await readFile(resolve(root,'quant/data/product/universe-list-v1.json.gz')))));
  await mkdir(resolve(output,UNIVERSE_SHARD_DIR),{recursive:true});
  for(const [key,part] of Object.entries(views.shards)){
   if(!/^[A-Z0-9_]{1,2}$/.test(key))throw Error('UNIVERSE_SHARD_KEY_INVALID');
   await writeFile(resolve(output,UNIVERSE_SHARD_DIR+key+'.json'),JSON.stringify(part));
  }
  await writeFile(resolve(output,UNIVERSE_NAMES_PATH),gzipSync(Buffer.from(JSON.stringify(views.names)),{level:9}));
 }
 for(const p of paths.filter(p=>GOLDEN_FILE.test(p))){
  await writeFile(resolve(output,p.replace(/\.json$/,'.chart.json')),JSON.stringify(goldenChartView(await load(p))));
 }
 const index=await load('quant/data/sec/inspector_index.json');
 await json('quant/data/sec/inspector_index.json',index);
 for(const name of ['quant-factor-inputs.json','coverage_matrix.json','pit_gates.json'])await json('quant/data/sec/'+name,await load('quant/data/sec/'+name));
 for(const company of index.companies){
  if(!/^[A-Z0-9.-]+$/.test(company.ticker)||!/^\d{10}$/.test(company.cik))throw Error('INVALID_INDEX_IDENTITY');
  const source=await load('quant/data/sec/inspector/'+company.ticker+'.json');
  if(source.cik!==company.cik)throw Error('INSPECTOR_IDENTITY_MISMATCH');
  await json('quant/data/sec/inspector/'+company.ticker+'.json',projectInspector(source));
 }
 // A serving projection of existing consumer facts, not a second SEC pipeline.
 // Bounded shards avoid thousands of filesystem allocation blocks; no universe download.
 const consumerPaths=paths.filter(p=>/^quant\/data\/sec\/consumer\/CIK[0-9]{10}\.json$/.test(p));
 if(consumerPaths.length){
  const manifest=await load('quant/data/universe/master-manifest.json'),eligible=new Set();
  for(const {shard} of manifest.shards.index){const members=await load('quant/data/universe/instruments/'+shard+'.json');for(const member of members.instruments)if(Master.inProductUniverse(member)&&/^\d{10}$/.test(member.cik))eligible.add(member.cik);}
  const quarterlyShards=new Map();
  for(const path of consumerPaths){const cik=path.match(/CIK([0-9]{10})/)[1];if(!eligible.has(cik))continue;
   const source=await load(path);if(source.cik!==cik)throw Error('QUARTERLY_IDENTITY_MISMATCH');const projection=projectQuarterly(source);if(!projection)continue;
   const shard=cik.slice(-2);if(!quarterlyShards.has(shard))quarterlyShards.set(shard,{schema:'vu-quant-quarterly-shard-1.0.0',shard,issuers:{}});quarterlyShards.get(shard).issuers[cik]=projection;
  }
  for(const [shard,payload] of quarterlyShards){
   const raw=Buffer.from(JSON.stringify(payload)),bytes=gzipSync(raw,{level:9}),target='quant/data/sec/quarterly/'+shard+'.json.gz';
   if(raw.length>1048576||bytes.length>131072)throw Error('QUARTERLY_SHARD_BUDGET_EXCEEDED');
   await mkdir(dirname(resolve(output,target)),{recursive:true});await writeFile(resolve(output,target),bytes);emitted.push({path:target,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
 }
 // Delivery-only compaction: preserve canonical shard contents and URLs.
 for(const p of paths.filter(p=>/^quant\/data\/universe\/instruments\/[^/]+\.json$/.test(p))){
  await writeFile(resolve(output,p),JSON.stringify(await load(p)));
 }
 // Standalone/QA releases need the same optional validated head as Pages.
 // Pages refreshes it again after data/live and approved consumer overlays.
 if(paths.includes('quant/app/stock-boot.js'))await writeStockHeadViews({source:root,site:output});
 const quantBundle=await writeQuantCode({root,output,paths});
 // Former entries (/vu2/, /Quant/) are one hop to the canonical product.
 // The query string travels along; /quant/ maps ?view=... to its routes.
 const legacyEntry='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="canonical" href="/quant/"><title>Vision Universe® Quant</title><script>location.replace("/quant/"+location.search+location.hash)</script></head><body><p><a href="/quant/">Vision Universe® Quant öffnen</a></p></body></html>';
 await mkdir(resolve(output,'vu2'),{recursive:true});
 await writeFile(resolve(output,'vu2/index.html'),legacyEntry);
 // Preserve the capitalized entry used in owner-facing launch links.
 await mkdir(resolve(output,'Quant'),{recursive:true});
 await writeFile(resolve(output,'Quant/index.html'),legacyEntry);
 // landing/ ist www.visionuniverse.de (Cloudflare Pages aus landing/, 16.12.2026): research liefert davon nur die Medien unter
 // landing/partner/media/ aus (delivery-allowlist.json); die Seite selbst wird ein Sprung auf www statt einer Kopie ohne Bilder.
 if(paths.includes('landing/index.html')&&permitted('landing/index.html')){
  await mkdir(resolve(output,'landing'),{recursive:true});
  await writeFile(resolve(output,'landing/index.html'),'<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="canonical" href="'+LANDING_WWW+'"><meta http-equiv="refresh" content="0;url='+LANDING_WWW+'"><title>Vision Universe</title><script>location.replace("'+LANDING_WWW+'")</script></head><body><a href="'+LANDING_WWW+'">www.visionuniverse.de</a></body></html>');
 }
 // Screener universe: a release projection of the Discover data shipped in
 // this very release, so the screener never lags the product it filters.
 // A failure must not block the whole site: the screener then shows its
 // "Daten nicht verfuegbar" state from the status file.
 let screener;
 try{const {writeUniverse}=await import('../../products/screener/producer/build-universe.mjs');screener=await writeUniverse({root,out:resolve(output,'screener/data'),log:()=>{}});}
 catch(e){screener={state:'UNAVAILABLE',reason:String(e&&e.message||e).slice(0,200)};await mkdir(resolve(output,'screener/data'),{recursive:true});await writeFile(resolve(output,'screener/data/status.json'),JSON.stringify(screener));}
 // Europa-Spalten des Screeners (Strang M, 08.11.2026): aus den Europa-Schlusskursen dieser Auslieferung, ebenfalls nicht blockierend.
 try{const {writeEurope}=await import('../../products/screener/producer/build-europe.mjs');screener={...screener,europe:await writeEurope({root,out:resolve(output,'screener/data'),log:()=>{}})};}
 catch(e){screener={...screener,europe:{state:'UNAVAILABLE',reason:String(e&&e.message||e).slice(0,200)}};}
 // Keep inert Discover templates and budgeted view files, concatenate only their dependency runs.
 // Aktienverzeichnis der Seite „Aktien“ (/markt/) aus denselben beiden Universen; ohne es meldet die Seite, dass die Liste fehlt.
 let verzeichnis;
 try{const {writeVerzeichnis}=await import('../../products/markt/producer/build-verzeichnis.mjs');verzeichnis=await writeVerzeichnis({root,us:resolve(output,'screener/data/universe-US_REAL.json'),europe:resolve(output,'screener/data/universe-EUROPE.json'),out:resolve(output,'markt/data'),log:()=>{}});}
 catch(e){verzeichnis={state:'UNAVAILABLE',reason:String(e&&e.message||e).slice(0,200)};}
 // Reports (/reports/): Datenstand des Moduls aus genau diesem Universum, den Discover-Reihen und den Kursformen.
 // Ein Fehler blockiert die Seite nicht; das Modul meldet dann, dass der Datenstand fehlt.
 let reports;
 try{const {writeReportData}=await import('../../products/reports/producer/build-data.mjs');reports=await writeReportData({root,universe:resolve(output,'screener/data/universe-US_REAL.json'),europe:resolve(output,'screener/data/universe-EUROPE.json'),out:resolve(output,'reports/data'),log:()=>{}});}
 catch(e){reports={state:'UNAVAILABLE',reason:String(e&&e.message||e).slice(0,200)};await mkdir(resolve(output,'reports/data'),{recursive:true});await writeFile(resolve(output,'reports/data/status.json'),JSON.stringify(reports));}
 // Mein Depot (/mein-depot/): eine Datei für alle aus Suchindex, Tagesreihen und ETF-Welt (Datenzweig liegt vor dem Bau im Baum).
 // Ein Fehler blockiert die Seite nicht; das Modul meldet dann, dass die Daten fehlen.
 let meinDepot;
 try{const {writeData}=await import('../../products/mein-depot/producer/build-data.mjs');meinDepot=await writeData({root,out:resolve(output,'mein-depot/data')});}
 catch(e){meinDepot={state:'UNAVAILABLE',reason:String(e&&e.message||e).slice(0,200)};console.error('::warning title=Mein Depot ohne Daten::'+meinDepot.reason);}
 if(paths.includes('discover/index.html')){const {bundleDiscover}=await import('../mobile/bundle-discover.mjs');await bundleDiscover({root,output});const {writeDiscoverHeroPreview}=await import('../ci/discover-hero-preview.mjs');await writeDiscoverHeroPreview({root,output});}
 const bytes=emitted.reduce((n,f)=>n+f.bytes,0);
 if(bytes>SEC_BUDGET||emitted.some(f=>f.bytes>2*1024*1024))throw Error('SEC_DELIVERY_BUDGET_EXCEEDED');
 const report={schemaVersion:1,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),storage:'EXISTING_R2_UNCHANGED',secBudget:SEC_BUDGET,secBytes:bytes,files:emitted,excluded:['quant/data/sec/consumer','quant/data/sec/canonical','quant/data/fundamentals'],screener,verzeichnis,reports,meinDepot,quantBundle,status:'PASS'};
 // Groessengrenze (fail closed, scripts/vu2/delivery-allowlist.json#sizeLimit): ein Bau ueber der Obergrenze bricht ab, bevor er ein Protokoll schreibt.
 // Das fertige Paket (nach Datenzweig, Company Intelligence und Zugangssperre) misst pages-release.yml mit derselben Grenze noch einmal.
 const packageSize=measurePackage(output),sizeCheck=assessSize(packageSize);
 if(sizeCheck.status==='FAIL')throw Error(sizeCheck.reason+(sizeCheck.detail?' '+sizeCheck.detail:''));
 if(sizeCheck.status==='WARN')console.error('::warning title=Auslieferung nahe der Obergrenze::'+sizeCheck.detail);
 report.packageSize={...packageSize,status:sizeCheck.status};
 await writeFile(resolve(output,'release-delivery.json'),JSON.stringify(report,null,2));
 // Generationenmanifest (ADR-008): jeder Releasebau benennt Code, Datenzweig und Nutzdatenhash. Additiv, ohne Einfluss auf den Bericht.
 try{writeManifest({root,site:output,stage:'BUILT'});}catch(e){console.error('::warning::release-manifest nicht geschrieben: '+String(e&&e.message||e));}
 return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const output=process.argv.find(a=>a.startsWith('--output='))?.slice(9);if(!output)throw Error('OUTPUT_REQUIRED');
 console.log(JSON.stringify(await buildRelease({root:process.cwd(),output}),null,2));
}
