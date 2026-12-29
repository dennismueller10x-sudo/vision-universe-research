/* VU2 product services: the only file in this experience that knows storage
 * paths. Existing scoped display policy is applied before market data reads.
 * Financial values come from existing validated panel; no new factor engine. */
(function(g){
'use strict';
const MarketSignals=typeof module!=='undefined'&&module.exports?require('./market-signal-contract.js'):g.VUMarketSignalContract;
const PortfolioWorkspace=typeof module!=='undefined'&&module.exports?require('./portfolio-workspace.js'):g.VUPortfolioWorkspace;
const WatchlistWorkspace=typeof module!=='undefined'&&module.exports?require('./watchlist-workspace.js'):g.VUWatchlistWorkspace;
const MarketHealth=typeof module!=='undefined'&&module.exports?require('./market-health-contract.js'):g.VUMarketHealthContract;
const MarketSession=typeof module!=='undefined'&&module.exports?require('./market-session-contract.js'):g.VUMarketSessionContract;
const CompareWorkspace=typeof module!=='undefined'&&module.exports?require('./compare-workspace.js'):g.VUCompareWorkspace;
const Methodology=typeof module!=='undefined'&&module.exports?require('../engines/methodology.js'):g.VUMethodology;
const Rules=typeof module!=='undefined'&&module.exports?require('../engines/rule-contract.js'):g.VURuleContract;
const Strategy=typeof module!=='undefined'&&module.exports?require('../engines/strategy.js'):g.VUStrategy;
const QuantWorkspace=typeof module!=='undefined'&&module.exports?require('./quant-workspace-contract.js'):g.VUQuantWorkspaceContract;
const SetupState=typeof module!=='undefined'&&module.exports?require('../engines/setup-state-contract.js'):g.VUSetupStateContract;
const SetupEngine=typeof module!=='undefined'&&module.exports?require('../engines/setup-engine.js'):g.VUSetupEngine;
const TechnicalWorkspace=typeof module!=='undefined'&&module.exports?require('./technical-workspace-contract.js'):g.VUTechnicalWorkspaceContract;
const IntradaySnapshot=typeof module!=='undefined'&&module.exports?require('../engines/realtime/intraday-snapshot.js'):g.VURealtime?.IntradaySnapshot;
const History=typeof module!=='undefined'&&module.exports?require('./fundamentals-contract.js'):g.VUFundamentalsContract;
const Directory=typeof module!=='undefined'&&module.exports?require('../engines/instrument-directory.js'):g.VUInstrumentDirectory;
const Master=typeof module!=='undefined'&&module.exports?require('../engines/company-master.js'):g.VUCompanyMaster;
const FactorEvidence=typeof module!=='undefined'&&module.exports?require('../engines/factor-evidence.js'):g.VUFactorEvidence;
const FundamentalInputs=typeof module!=='undefined'&&module.exports?require('../engines/fundamental-inputs.js'):g.VUFundamentalInputs;
const IntelligenceBrief=typeof module!=='undefined'&&module.exports?require('../engines/intelligence-brief.js'):g.VUIntelligenceBrief;
const Classification=typeof module!=='undefined'&&module.exports?require('../engines/instrument-classification.js'):g.VUInstrumentClassification;
const ChangeEngine=typeof module!=='undefined'&&module.exports?require('../engines/change-engine.js'):g.VUChangeEngine;
const HistoricalCases=typeof module!=='undefined'&&module.exports?require('../engines/historical-cases.js'):g.VUHistoricalCases;
const QuantRadar=typeof module!=='undefined'&&module.exports?require('../engines/quant-radar.js'):g.VUQuantRadar;
const SignalBacktest=typeof module!=='undefined'&&module.exports?require('../engines/signal-backtest.js'):g.VUSignalBacktest;
const StrategyMatch=typeof module!=='undefined'&&module.exports?require('../engines/strategy-match.js'):g.VUStrategyMatch;
const MarketRegime=typeof module!=='undefined'&&module.exports?require('../engines/market-regime.js'):g.VUMarketRegime;
const ReturnSeries=typeof module!=='undefined'&&module.exports?require('../engines/return-series.js'):g.VUReturnSeries;
const RealtimeCapability=typeof module!=='undefined'&&module.exports?require('./realtime-capability.js'):g.VURealtimeCapability;
const Freshness=typeof module!=='undefined'&&module.exports?require('../engines/realtime/freshness.js'):(g.VURealtime&&g.VURealtime.Freshness);
function create(options){
 const load=options.loadJSON, policy=options.displayPolicy, queryEngine=options.queryEngine; let ready,configReady;
 const directory=Directory.create({loadJSON:load});
 async function compressedJSON(path){
  const loader=options.loadCompressedJSON||g.QuantShell?.loadCompressedJSON;
  if(loader)return loader(path);
  // Only this service constructs these same-origin materialized paths.
  if(!/^\/quant\/data\/sec\/quarterly\/[0-9]{2}\.json\.gz$/.test(path)&&
     !/^\/quant\/data\/product\/factor-evidence-v1\/(?:[A-Z0-9._-]{2}|screening)\.json\.gz$/.test(path)&&
     !/^\/quant\/data\/product\/setup-observations-v1\/(?:[A-Z0-9._-]{2}|screen-index)\.json\.gz$/.test(path)&&
     !/^\/quant\/data\/product\/pattern-match-v1\/[A-Z0-9._-]{2}\.json\.gz$/.test(path)&&
     path!=='/quant/data/product/strategy-index-v1.json.gz'&&
     !/^\/quant\/data\/product\/radar-history\/events\/\d{4}-\d{2}-\d{2}\.json\.gz$/.test(path)&&
     !/^\/quant\/data\/product\/technical-signals-v1\/(?:[A-Z0-9._-]{2}|by-ticker\/[A-Z0-9.-]{1,12}|signals-(?:5|20|60))\.json\.gz$/.test(path))throw Error('INVALID_ARTIFACT_PATH');
  const response=await fetch(path,{credentials:'omit'});if(!response.ok)throw Error('SOURCE_MISSING');
  const input=new Uint8Array(await response.arrayBuffer());if(input.length>131072)throw Error('ARTIFACT_TOO_LARGE');
  if(input[0]!==31||input[1]!==139){if(response.headers.get('content-encoding')==='gzip')return JSON.parse(new TextDecoder().decode(input));throw Error('INVALID_COMPRESSION');}
  if(typeof DecompressionStream!=='function')throw Error('DECOMPRESSION_UNSUPPORTED');
  const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),chunks=[];let length=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>1048576)throw Error('ARTIFACT_TOO_LARGE');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const output=new Uint8Array(length);let offset=0;for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder().decode(output));
 }
 async function identity(ticker){
  const result=await directory.getInstrument(ticker),i=result.instrument;
  if(result.status!=='OK'||!i||i.symbol!==ticker||!Master.inProductUniverse(i)||!/^vu_[a-f0-9]+$/.test(i.instrumentId)||!i.masterMemberId||!(i.legacyIds||[]).includes(i.masterMemberId))return null;
  return i;
 }
 /* Variante B (Steuerung 05.11.2026, Eignung aus Security Master 1.3.0): belegte Nicht-Aktien (ETF, Fonds,
    Anleihen) gehoeren nicht zum Aktien-Produktuniversum, bleiben aber im Verzeichnis auffindbar. Fuer sie gibt es
    statt INVALID_IDENTITY eine benannte Absage mit Name und Papierart - keine Kurse, keine Aktienaussage. */
 async function outsideEquityUniverse(ticker){
  try{const result=await directory.getInstrument(ticker),i=result.instrument;
   if(result.status!=='OK'||!i||i.symbol!==ticker||Master.inProductUniverse(i)||i.productEligibility!=='EXCLUDED')return null;
   if(!/^CONFIRMED_NON_EQUITY:/.test(String(i.productEligibilityReason||'')))return null;
   return {state:'UNAVAILABLE',reason:'OUTSIDE_EQUITY_UNIVERSE',identityState:'OUTSIDE_PRODUCT',stocks:[],
    instrument:{ticker:i.symbol,name:i.companyName||null,securityClass:i.securityClass||i.securityType||null,
     eligibilityReason:i.productEligibilityReason,exchange:i.exchange||null}};
  }catch{return null;}
 }
 function canonicalIdentity(i){return !!i&&Master.inProductUniverse(i)&&/^vu_[a-f0-9]+$/.test(i.instrumentId)&&!!i.masterMemberId&&(i.legacyIds||[]).includes(i.masterMemberId);}
 function identityModel(i){return {securityId:i.instrumentId,instrumentId:i.instrumentId,masterMemberId:i.masterMemberId,issuerId:i.issuerId||null,ticker:i.symbol,name:i.companyName||i.symbol,productEligibility:i.productEligibility};}
 async function searchInstruments(query,{limit=12}={}){
  const q=String(query||'').trim();if(!q)return {state:'AVAILABLE',entries:[],scope:'CANONICAL_PRODUCT_UNIVERSE'};
  const boundedLimit=Math.max(1,Math.min(30,Number.isInteger(limit)?limit:12));let failed=false;
  // Directory owns indexing, ranking and identity resolution. Isolate failures
  // per request because its optional-shard API otherwise treats I/O as no hits.
  const searchDirectory=Directory.create({loadJSON:async path=>{try{return await load(path);}catch(e){failed=true;throw e;}}});
  try{const result=await searchDirectory.search(q,{limit:boundedLimit*3});
   const resolved=await Promise.all(result.entries.map(e=>searchDirectory.getInstrument({symbol:e.s,instrumentId:e.i})));
   if(failed)return {state:'SOURCE_MISSING',reason:'DIRECTORY_SOURCE_UNAVAILABLE',entries:[]};
   const seen=new Set(),entries=[];
   for(let index=0;index<resolved.length;index++){const i=resolved[index].instrument,e=result.entries[index];if(resolved[index].status!=='OK'||!canonicalIdentity(i)||i.instrumentId!==e.i||seen.has(i.masterMemberId))continue;seen.add(i.masterMemberId);entries.push(identityModel(i));}
   return {state:'AVAILABLE',entries:entries.slice(0,boundedLimit),scope:'CANONICAL_PRODUCT_UNIVERSE',limited:result.entries.length===boundedLimit*3||entries.length>boundedLimit};
  }catch{return {state:'SOURCE_MISSING',reason:'DIRECTORY_SOURCE_UNAVAILABLE',entries:[]};}
 }
 async function identityOnlyStock(ticker,reason='PRODUCT_DATA_NOT_CONNECTED'){
  try{const result=await directory.getInstrument(ticker),i=result.instrument;if(result.status!=='OK'||i?.symbol!==ticker||!canonicalIdentity(i))return unavailable('INVALID_IDENTITY');
   const missing={state:'UNAVAILABLE',reason};
   return {...identityModel(i),state:'UNAVAILABLE',identityState:'AVAILABLE',reason,availability:{fundamentals:{...missing},history:{...missing},technical:{...missing},quant:{...missing},intraday:{...missing},realtime:{...missing}},workspaces:workspaces(ticker)};
  }catch{return unavailable('SOURCE_MISSING');}
 }
 function config(){if(!configReady)configReady=Promise.all([
  load('/quant/config/development-preview.json'),load('/quant/config/feature-gates.json')
 ]).then(([preview,gates])=>{policy.declareFromConfig(preview);return {preview,gates:policy.gatesFromConfig(gates)};}).catch(e=>{configReady=null;throw e;});return configReady;}
 function init(){if(!ready)ready=Promise.all([
  config(),
  load('/quant/data/sec/quant-factor-inputs.json').catch(()=>null)
 ])
 .then(([c,panel])=>{
   return {...c,panel,capabilities:null,productSummary:null,factorIndex:null};
 }).catch(e=>{ready=null;throw e;});return ready;}
 async function hydrateCapabilities(c){
  if(c.capabilities)return c;
  const [capabilities,productSummary]=await Promise.all([load('/quant/data/universe/market-capability.json'),load('/quant/data/product/capabilities-summary-v1.json').catch(()=>null)]);
  c.capabilities=capabilities;c.productSummary=productSummary;return c;
 }
 /* Die Aktienseite braucht EIN Mitglied, nicht das Universum (1,2 MB): sein
  * Shard (Release-Build, wenige KB, Schluessel Master.shardKey wie bei den
  * Faktor-Shards). Ohne Shard - lokal, alter Stand - die Universumsdatei.
  * Ist das Universum schon geladen, gilt es. Der Shard traegt die
  * Mitgliedsobjekte unveraendert und in derselben Reihenfolge; das
  * Ergebnis ist dasselbe wie members.find(m=>m.s===ticker) ueber die
  * volle Datei. c.capabilities bleibt dem vollen Universum vorbehalten. */
 async function memberFor(c,ticker){
  const fromUniverse=x=>(x.capabilities.members||[]).find(m=>m.s===ticker);
  if(c.capabilities)return fromUniverse(c);
  const key=Master.shardKey(ticker);
  const shard=await load('/quant/data/universe/capability-shards/'+key+'.json').catch(()=>null);
  if(!shard||shard.shard!==key||!Array.isArray(shard.members))return fromUniverse(await hydrateCapabilities(c));
  return shard.members.find(m=>m.s===ticker);
 }
 /* Die Produktprojektion (Release-Build, factor-product-projection.js) traegt
  * genau die Felder, die broadRow liest: 3,4 statt 19,2 MB. Ohne sie (lokal,
  * alter Stand) gilt die volle Datei. */
 /* Die Aktienseite braucht eine Faktorzeile, nicht das Universum: ihr Shard
  * (Release-Build, wenige KB). Ohne Shard - lokal, alter Stand - die
  * Universumsdatei. Ist das Universum schon geladen, gilt es. Shard-Zeilen
  * liegen im gemeinsamen Kontext (factorShardIndex), damit auch die
  * Arbeitsbereiche der Seite sie sehen. */
 async function factorsFor(c,ticker){
  if(c.factorIndex)return c;
  const shard=await load('/quant/data/market/factors/product-shards/'+Master.shardKey(ticker)+'.json').catch(()=>null);
  if(!shard||!Array.isArray(shard.securities))return hydrateFullUniverseFactors(c);
  const idx=c.factorShardIndex||(c.factorShardIndex=Object.create(null));
  shard.securities.forEach(f=>{if(f&&f.ticker)idx[f.ticker]=f;if(f&&f.securityId)idx[f.securityId]=f;});
  return c;
 }
 /* Eine Faktorzeile aus dem Universum oder aus einem geladenen Shard. */
 function factorRowOf(c,...keys){for(const ix of [c.factorIndex,c.factorShardIndex])if(ix)for(const k of keys)if(k&&ix[k])return ix[k];return null;}
 async function hydrateFullUniverseFactors(c){
  if(c.factorIndex)return c;
  const factors=await load('/quant/data/market/factors/factors-FULL_UNIVERSE-product.json').catch(()=>load('/quant/data/market/factors/factors-FULL_UNIVERSE.json'));
   const factorIndex=Object.create(null);
   const list=Array.isArray(factors&&factors.securities)?factors.securities:Object.values((factors&&factors.securities)||{});
   list.forEach(f=>{if(f&&f.ticker)factorIndex[f.ticker]=f;if(f&&f.securityId)factorIndex[f.securityId]=f;});
  c.factors=factors;c.factorIndex=factorIndex;return c;
 }
 function permission(c,ticker,form){
  const args={providerId:'tiingo',dataClass:'marketData',form:form||'derived',ticker,gates:c.gates};
  const publicGrant=policy.check({...args,audience:'public'});
  return publicGrant.allowed?publicGrant:policy.check({...args,audience:'development_preview'});
 }
 function unavailable(reason){return {state:'UNAVAILABLE',reason,stocks:[]};}
 function metric(value,unit){return {value:Number.isFinite(value)?value:null,unit,state:Number.isFinite(value)?'AVAILABLE':'SOURCE_MISSING'};}
 function validDate(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;}
 async function row(c,ticker){
  const s=c.panel&&c.panel.securities&&c.panel.securities[ticker];
  if(!s||!s.available||s.ticker!==ticker||s.securityId!=='sec_'+ticker)return null;
  if(!s.provenance||s.provenance.isMock!==false)return null;
  const instrument=await identity(ticker);if(!instrument)return null;
  const marketDate=s.marketData&&s.marketData.asOf;
  if(!validDate(marketDate)||marketDate>new Date().toISOString().slice(0,10))return null;
  const f=s.fundamentals||{};
  if(!validDate(f._asOfAvailableAt)||f._asOfAvailableAt>new Date().toISOString().slice(0,10))return null;
  const allowed=permission(c,ticker).allowed;
  const m=(key,unit,market=false)=>metric(market&&!allowed?null:f[key],unit);
  return {securityId:instrument.instrumentId,instrumentId:instrument.instrumentId,masterMemberId:instrument.masterMemberId,issuerId:instrument.issuerId,sourceSecurityId:s.securityId,ticker,name:s.reference.name,industry:s.reference.industry||null,
   state:'AVAILABLE',marketState:allowed?'AVAILABLE':'UNAVAILABLE',asOf:s.marketData&&s.marketData.asOf,
   fundamentalsAsOf:s.asOfPeriodEnd,availableAt:f._asOfAvailableAt||null,
   price:permission(c,ticker,'raw').allowed?m('price','USD',true):{value:null,unit:'USD',state:'UNAVAILABLE',reason:'DISPLAY_NOT_PERMITTED'},momentum6m:m('momentum6m','percent',true),
   above200:m('priceTo200dma','percent',true),above50:m('priceTo50dma','percent',true),
   revenueGrowth:m('revenueGrowth','percent'),operatingMargin:m('operatingMargin','percent'),
   fcfMargin:m('fcfMargin','percent'),roic:m('roic','percent'),drawdown:m('maxDrawdown','percent',true),
   provenance:{fundamentals:'SEC EDGAR',market:allowed?'Kursdatenanbieter EOD':null,methodology:'/quant/data-inspector/',
    marketMetricOwner:'quant/engines/factors.js',marketUnits:'percent; legacy definition, not market-factors ratio aliases'},
   workspaces:workspaces(ticker)};
 }
 /* Broad product projection.  This is deliberately only a projection over
  * the already published Company/Security Master capability and factor
  * artifacts.  It does not create a second universe or a new factor engine.
  * A missing factor row remains missing (fail closed). */
 function broadRow(c,member){
  if(!member||typeof member.s!=='string'||typeof member.i!=='string'||typeof member.m!=='string')return null;
  /* WANN EINE ZEILE EINE FAKTORAUSWERTUNG HAT.
   *
   * Bis zum 28.09.2026 stand hier `!!f||Number(member.b)>0` - also: es
   * genuegt, dass die Kapazitaetsdatei Handelstage kennt. Gemessen hat die
   * Uebersicht damit 6.755 Titel als faktorbewertet gefuehrt, waehrend es
   * 6.296 Faktorzeilen gibt: 459 Zeilen behaupteten eine Auswertung, die die
   * Aktienseite drei Klicks spaeter verneint ("liegt nicht vor"). 14 von 52
   * Faellen einer Probe waren Papiere, die gar keine Aktie sind.
   *
   * Die Zahl der Handelstage ist eine Voraussetzung, kein Ergebnis. Geprueft
   * wird deshalb nur noch, ob eine Zeile da ist; der Faktorindex deckt sich
   * gemessen genau mit den Zeilen in den Schichtdateien (6.296 zu 6.296, in
   * beide Richtungen 0 Abweichung). */
  const f=factorRowOf(c,member.m,member.s),factorReady=!!f;
  const v=f&&f.values||{}, candidate=c.panel&&c.panel.securities&&c.panel.securities[member.s],today=new Date().toISOString().slice(0,10),legacy=candidate&&candidate.available&&candidate.provenance?.isMock===false&&validDate(candidate.marketData?.asOf)&&candidate.marketData.asOf<=today?candidate:null;
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  const derived=(value,unit)=>({value:finite(value)?value:null,unit,state:finite(value)?'AVAILABLE':'SOURCE_MISSING'});
  const capability={
   profile:true,priceHistory:member.ph===true,priceSnapshot:member.ps===true,
   fundamentals:member.fr===true,factors:factorReady,technical:member.t==='TECHNICAL_READY',
   lastPriceDate:member.l||null,firstPriceDate:member.f||null
  };
  const lf=legacy&&legacy.fundamentals||{};
  const choose=(a,b)=>finite(a)?a:(finite(b)?b:null);
  return {securityId:member.i,instrumentId:member.i,masterMemberId:member.m,issuerId:null,
   ticker:member.s,name:member.s,industry:null,state:'AVAILABLE',identityState:'AVAILABLE',
   marketState:member.ps===true?'AVAILABLE':'UNAVAILABLE',
   factorState:factorReady?'AVAILABLE':'UNAVAILABLE',factorReason:factorReady?null:'NO_FACTOR_ROW',
   capabilities:capability,asOf:f&&f.asOf||member.l||null,
   price:finite(lf.price)?{value:lf.price,unit:'USD',state:'AVAILABLE'}:{value:null,unit:'USD',state:'UNAVAILABLE',reason:'NO_PUBLISHED_PRICE_LEVEL'},
   momentum6m:derived(choose(lf.momentum6m,v.returns&&v.returns['6M']),'ratio'),
   momentum12m:derived(choose(lf.momentum12m,v.returns&&v.returns['12M']),'ratio'),
   priceTo200dma:derived(choose(lf.priceTo200dma,v.distanceToSMA200),'ratio'),priceTo50dma:derived(choose(lf.priceTo50dma,v.distanceToSMA50),'ratio'),
   distanceTo52wHigh:derived(v.distanceTo52wHigh,'ratio'),volatility:derived(v.volatility252d,'ratio'),
   drawdown:derived(choose(lf.maxDrawdown,v.maxDrawdown252d),'ratio'),
   above200:derived(choose(lf.priceTo200dma,v.distanceToSMA200),'ratio'),above50:derived(choose(lf.priceTo50dma,v.distanceToSMA50),'ratio'),
   revenueGrowth:derived(lf.revenueGrowth,'percent'),operatingMargin:derived(lf.operatingMargin,'percent'),fcfMargin:derived(lf.fcfMargin,'percent'),roic:derived(lf.roic,'percent'),
   provenance:{market:f?'Kursdatenanbieter EOD factor artifact':null,sourcePath:f?'/quant/data/market/factors/factors-FULL_UNIVERSE.json':null,
    dataQuality:f&&f.dataQuality||'SOURCE_MISSING',fieldStatus:f&&f.fieldStatus||null,methodology:f&&f.basis||null},
   workspaces:workspaces(member.s)};
 }
 function applyConsumer(stock,consumer){
  if(!consumer||consumer.dataMode!=='real'||consumer.isMock===true)return stock;
  const metrics=consumer.metrics||{},latest=consumer.fundamentals?.latest||{},derived=latest.derived||{};
  const measured=(value,unit)=>Number.isFinite(value)?{value,unit,state:'AVAILABLE'}:null,scaled=(value,unit)=>Number.isFinite(value)?measured(value*100,unit):null;
  /* DER NAME KOMMT NICHT VON HIER.
   *
   * Gemessen am 26.09.2026: bei 4.719 von 5.984 Titeln nannte die Uebersicht
   * einen anderen Namen als die Aktienseite - "Apple Inc." gegen "Apple",
   * "JPMorgan Chase & Co." gegen "JPMorgan Chase & Company", und bei AACI
   * "Armada Acquisition Corp. III" gegen "Armada Acquisition Corp I", wo eine
   * der beiden Angaben ueber die IDENTITAET falsch ist. Ursache war diese
   * Zeile: der Konsum-Export hat den Namen des Wertpapierstamms ueberschrieben.
   *
   * Der Namensvertrag (company-naming-1.0.0) legt EINE Ebene als Produktname
   * fest, und die fuehrt der Stamm. Die Branche bleibt, die kennt der Stamm
   * nicht. */
  stock.industry=consumer.industry||consumer.sector||stock.industry;
  stock.price=measured(consumer.price?.value,'USD')||stock.price;
  stock.consumerMetrics=metrics;if(stock.capabilities?.fundamentals===false)return stock;
  stock.revenueGrowth=scaled(metrics.f_revenueGrowthTTM,'percent')||stock.revenueGrowth;
  stock.operatingMargin=scaled(derived.operatingMargin,'percent')||stock.operatingMargin;
  stock.fcfMargin=scaled(derived.fcfMargin,'percent')||stock.fcfMargin;
  stock.netMargin=scaled(metrics.f_netMargin,'percent');stock.roe=scaled(metrics.f_roe,'percent');
  stock.pe=measured(metrics.f_pe,'x');stock.ps=measured(metrics.f_ps,'x');stock.fcfYield=scaled(metrics.f_fcfYield,'percent');
  stock.fundamentalsAsOf=latest.annual?.revenue?.end||stock.fundamentalsAsOf||stock.asOf;
  stock.availableAt=latest.annual?.revenue?.filed||stock.availableAt||stock.asOf;
  return stock;
 }
 async function consumerFor(ticker){try{return await load('/discover/data/stocks/US_REAL/'+ticker+'.json');}catch{return null;}}
 function broadQuantWorkspace(stock){
  const finite=v=>typeof v==='number'&&Number.isFinite(v), metric=(id,label,value,unit,reason,asOf)=>({metricId:id,label,unit:unit||'pct',value:finite(value)?value:null,state:finite(value)?'AVAILABLE':'SOURCE_MISSING',reason:reason||(!finite(value)?'SOURCE_MISSING':null),description:'Bestehende veröffentlichte Evidenz; kein aktivierter Quant-V2-Score.',owner:'quant/engines/factors.js',registryId:'factor.'+id,definitionVersion:'1.0.0',catalog:'quant/engines/metric-registry.js',panelVersion:'quant-evidence-1.0.0',asOf:asOf||stock.asOf,availableAt:asOf||stock.asOf});
  const v=stock._factorValues||{};
  const families=[
   ['quality','Quality','Wie belastbar ist die Ertragskraft?',[metric('operatingMargin','Operative Marge',stock.operatingMargin?.value,'pct'),metric('netMargin','Nettomarge',stock.netMargin?.value,'pct'),metric('roe','Eigenkapitalrendite',stock.roe?.value,'pct'),metric('roic','ROIC',stock.roic?.value,'pct')]],
   ['growth','Growth','Wie verändert sich das Geschäft?',[metric('revenueGrowth','Umsatzwachstum',stock.revenueGrowth?.value,'pct')]],
   ['momentum','Momentum','Wie entwickelt sich der Kurs?',[metric('momentum6m','Kursentwicklung · 6M',finite(stock.momentum6m?.value)?stock.momentum6m.value*100:null,'pct'),metric('momentum12m','Kursentwicklung · 12M',finite(stock.momentum12m?.value)?stock.momentum12m.value*100:null,'pct'),metric('priceTo200dma','Abstand zum 200-Tage-Durchschnitt',finite(stock.priceTo200dma?.value)?stock.priceTo200dma.value*100:null,'pct')]],
   ['value','Value','Wie steht der Preis zum Geschäft?',[metric('priceEarnings','Kurs-Gewinn-Verhältnis',stock.pe?.value,'x'),metric('priceSales','Kurs-Umsatz-Verhältnis',stock.ps?.value,'x'),metric('fcfYield','Free-Cashflow-Rendite',stock.fcfYield?.value,'pct')]],
   ['profitability','Profitability','Wie effizient arbeitet das Unternehmen?',[metric('fcfMargin','FCF-Marge',stock.fcfMargin?.value,'pct'),metric('netMargin','Nettomarge',stock.netMargin?.value,'pct')]],
   ['revisions','Revisions','Wie verändern sich Analystenerwartungen?',[metric('earningsRevisions','Earnings Revisions',null,'percent','LICENSED_ANALYST_PIT_NOT_AVAILABLE')]],
   ['risk','Risk','Welche Risiken zeigen die Kursdaten?',[metric('volatility','Volatilität',finite(stock.volatility?.value)?stock.volatility.value*100:null,'pct'),metric('maxDrawdown','Maximaler Drawdown',finite(stock.drawdown?.value)?Math.abs(stock.drawdown.value*100):null,'pct')]]
  ];
  return {state:'AVAILABLE',version:'quant-evidence-1.0.0',ticker:stock.ticker,name:stock.name,asOf:stock.asOf,fundamentalsAsOf:stock.fundamentalsAsOf||stock.asOf,availableAt:stock.availableAt||stock.asOf,score:{state:'UNAVAILABLE',reason:'QUANT_V2_NOT_ACTIVE'},pitEligible:false,families:families.map(([id,label,question,metrics])=>({id,label,question,metrics})),methodology:FactorEvidence.DERIVED_FROM,methodologyState:'SPECIFIED_NOT_ACTIVE',methodologyHref:'/quant/data-inspector/',legacyHref:'/quant/#/aktie/'+encodeURIComponent(stock.ticker)};
 }
 async function setupFor(stock){
  if(!SetupState||!stock)return null;
  const asOf=validDate(stock.asOf)?stock.asOf:new Date().toISOString().slice(0,10),observedAt=new Date().toISOString();
  try{return SetupState.fromCurrentSnapshot({identity:{instrumentId:stock.instrumentId,securityId:stock.masterMemberId,ticker:stock.ticker},observedAt,asOf,dataCutoff:asOf,provenance:{dataMode:'real',isMock:false,source:'vision-universe:materialized-product-data',dataVersion:'product-data-1.0.0',methodologyVersions:{setupState:'setup-state-1.0.0'},parametersHash:'0000000000000000'},evidenceRefs:[]});}catch{return null;}
 }
 function workspaces(t){const q=encodeURIComponent(t);return [
  ['Full Chart','/quant/#/aktie/'+q],['Technical','/elliott/#/'+q],
  ['Elliott','/elliott/#/'+q+'?ansicht=profi'],
  ['Historische Fundamentals','/quant/#/aktie/'+q+'/zahlen'],['Quant','/quant/#/aktie/'+q],
  ['Vergleichen','/quant/#/vergleich/'+q],['Anlagestil wählen','/quant/#/stile']
 ].map(([label,href])=>({label,href}));}
 function technicalShard(ticker){return (ticker+'_').slice(0,2).replace(/[^A-Z0-9._-]/g,'_');}
 /* Factor DNA and What-Changed for one title. The artifact carries a
  * withheld composite by construction; this reader refuses anything that
  * claims otherwise rather than rendering a score the gate forbids. */
 /* Quant-V2-Evidenz als Screening-Zeile. Die Spalten sind kanonische
  * Katalogfelder des Namensraums quantV2.factorEvidence; Quant V1 bleibt
  * davon unberuehrt und wird nie in dieselbe Zeile gemischt. */
 /* Abdeckung je Faktor (Anzahl Aktien mit Wert im Produktuniversum, bandSemantics.universe) fuer die Oberflaeche: ein Faktor mit 0
  * wird nicht angezeigt, bis er Werte hat (VUFactorCoverage, gelesen von assets/vu-ui.js und quant/app/view-model.js). */
 function noteCoverage(p){try{const u=p&&p.bandSemantics&&p.bandSemantics.universe;if(u&&typeof u==='object')globalThis.VUFactorCoverage=Object.assign({},globalThis.VUFactorCoverage||{},u);}catch(e){}}
 let screeningPromise=null;
 async function getFactorEvidenceScreening(){
  if(!screeningPromise)screeningPromise=(async()=>{
   try{
    const payload=await compressedJSON('/quant/data/product/factor-evidence-v1/screening.json.gz');
    noteCoverage(payload);
    const versionState=FactorEvidence.screeningVersionState(payload);
    /* Ein Artefakt aus der vorigen Methodikversion ist nicht kaputt,
       sondern veraltet - und das sagt es auch. Beides als INVALID zu
       melden hiesse, bei jedem Versionswechsel einen Defekt
       anzuzeigen. */
    if(versionState==='SUPERSEDED')return {state:'UNAVAILABLE',reason:'METHODOLOGY_VERSION_SUPERSEDED',publishedMethodology:payload.methodologyVersion,expectedMethodology:FactorEvidence.METHODOLOGY_VERSION,rows:[]};
    if(versionState!=='CURRENT')return {state:'UNAVAILABLE',reason:'INVALID_SCREENING_ARTIFACT',rows:[]};
    const rows=Object.entries(payload.rows).map(([ticker,values])=>FactorEvidence.screeningRow(ticker,values,payload.fields)).filter(Boolean);
    return {state:'AVAILABLE',namespace:payload.namespace,methodologyVersion:payload.methodologyVersion,
     asOf:payload.asOf,fields:payload.fields,publication:payload.publication,factorWeights:payload.factorWeights||null,rows};
   }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING',rows:[]};}
  })();
  return screeningPromise;
 }
 /* Strategy Match liest ausschliesslich Quant-V2-Evidenz. Der Vertrag
  * nennt den erlaubten Namensraum, und die Engine weist ein Profil ab,
  * das darueber hinausgreift - deshalb steht hier keine zweite Pruefung. */
 /* Rangliste des Gesamtwerts (vu-profile-mean-1.0.0, Erzeuger build-factor-evidence.mjs). */
 let profileRankingPromise=null;
 async function getProfileRanking(){
  if(!profileRankingPromise)profileRankingPromise=(async()=>{
   try{
    const p=await compressedJSON('/quant/data/product/factor-evidence-v1/profile-mean/ranking.json.gz');
    if(!p||p.schemaVersion!=='profile-ranking-1.0.0'||!Array.isArray(p.fields)||!p.rows)return {state:'UNAVAILABLE',reason:'INVALID_PROFILE_RANKING_ARTIFACT',rows:[]};
    const rows=Object.entries(p.rows).map(([ticker,v])=>{const r={ticker};p.fields.forEach((f,i)=>{r[f]=typeof v[i]==='number'||typeof v[i]==='string'?v[i]:null;});return r;});
    return {state:'AVAILABLE',methodologyVersion:p.methodologyVersion,asOf:p.asOf,total:p.total,minimumFactors:p.minimumFactors,factorOrder:p.factorOrder,rows};
   }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING',rows:[]};}
  })();
  return profileRankingPromise;
 }
 /* Rangliste des Quant Scores (vu-quant-score-1.0.0, Erzeuger build-factor-evidence.mjs). */
 let quantRankingPromise=null;
 async function getQuantRanking(){
  if(!quantRankingPromise)quantRankingPromise=(async()=>{
   try{
    const p=await compressedJSON('/quant/data/product/factor-evidence-v1/quant-score/ranking.json.gz');
    if(!p||p.schemaVersion!=='quant-score-ranking-1.0.0'||!Array.isArray(p.fields)||!p.rows)return {state:'UNAVAILABLE',reason:'INVALID_QUANT_RANKING_ARTIFACT',rows:[]};
    const rows=Object.entries(p.rows).map(([ticker,v])=>{const r={ticker};p.fields.forEach((f,i)=>{r[f]=typeof v[i]==='number'||typeof v[i]==='string'?v[i]:null;});return r;});
    return {state:'AVAILABLE',methodologyVersion:p.methodologyVersion,asOf:p.asOf,total:p.total,minimumWeight:p.minimumWeight,factorOrder:p.factorOrder,factorWeights:p.factorWeights||{},rows};
   }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING',rows:[]};}
  })();
  return quantRankingPromise;
 }
 let profilesPromise=null;
 /* HISTORISCHE VERGLEICHSFAELLE JE TITEL.
  * Die Frage ist "wann galt diese Kurslage hier schon einmal und was kam
  * danach" - und sie wird aus zwei bereits veroeffentlichten Quellen
  * beantwortet, ohne neues Artefakt und ohne neue Datenquelle: dem
  * Pattern-Buendel (welche Begriffe gelten heute, und wie lauten sie) und
  * der eigenen Wochenreihe des Titels (MAX, SPLIT_ADJUSTED), die
  * getHistoricalPriceHistory schon vollstaendig gegen ihren Vertrag
  * prueft. Gerechnet wird mit der Studien-Engine, nicht mit einer zweiten.
  */
 async function getHistoricalCases(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  if(!HistoricalCases)return unavailable('SOURCE_MISSING');
  try{
   const key=technicalShard(ticker);
   const shard=await compressedJSON('/quant/data/product/pattern-match-v1/'+key+'.json.gz');
   if(shard?.schemaVersion!=='pattern-match-1.0.0'||shard.shard!==key)return unavailable('INVALID_PATTERN_MATCH_ARTIFACT');
   const source=shard.instruments?.[ticker];
   if(!source)return unavailable('NOT_COVERED_BY_PATTERN_MATCH');
   const history=await getHistoricalPriceHistory(ticker,{range:'MAX',grain:'weekly'});
   if(history.state!=='AVAILABLE')return unavailable(history.reason||'HISTORY_UNAVAILABLE');
   const result=HistoricalCases.assess({bars:history.bars,vocabulary:HistoricalCases.vocabulary(shard),holds:source.holds||[]});
   return {...result,ticker,asOf:shard.asOf||null,seriesAsOf:history.asOf||null,
    priceSeriesType:history.adjustmentStatus||null,
    /* Die marktweite Ebene wird hier nicht gerechnet - nur benannt, damit
     * die Flaeche beide Ebenen nebeneinander stellen kann. */
    marketWide:{available:Array.isArray(shard.findings)&&shard.findings.length>0,
     caveats:shard.caveats||null,baseRate:shard.baseRate??null,horizonMonths:shard.horizonMonths??null}};
  }catch{return unavailable('SOURCE_MISSING');}
 }
 async function getStrategyProfiles(){
  if(!profilesPromise)profilesPromise=(async()=>{
   try{
    const contract=await load('/quant/methodology/strategy-profiles-v1.json');
    const validation=StrategyMatch.validateContract(contract);
    return validation.valid?{state:'AVAILABLE',contract}:{state:'UNAVAILABLE',reason:'INVALID_PROFILE_CONTRACT',errors:validation.errors};
   }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
  })();
  return profilesPromise;
 }
 async function getStrategyMatch(ticker,evidence){
  ticker=String(ticker||'').toUpperCase();
  /* Ein Titel braucht keine Universumstabelle. Dieselben veroeffentlichten
     Faktoren wie im Screening, derselbe Katalog-Namensraum, dieselbe Engine.
     Der alte Leseweg bleibt fuer fehlende/alte Einzelartefakte erhalten. */
  const factors=await (evidence||getFactorEvidence(ticker)).catch(()=>null);
  if(factors?.state==='AVAILABLE'){
   const profiles=await getStrategyProfiles();
   if(profiles.state!=='AVAILABLE')return {state:'UNAVAILABLE',reason:profiles.reason||'PROFILES_UNAVAILABLE',profiles:[]};
   const fields=FactorEvidence.FACTOR_ORDER.map(id=>FactorEvidence.NAMESPACE+'.'+id);
   const values=FactorEvidence.FACTOR_ORDER.map(id=>{
    const f=factors.factors.find(f=>f.id===id);
    return f?.state==='AVAILABLE'?f.score:null;
   });
   fields.push(FactorEvidence.NAMESPACE+'.availableFactors');
   values.push(values.filter(value=>value!==null).length);
   return {...StrategyMatch.evaluate(profiles.contract,FactorEvidence.screeningRow(ticker,values,fields)),ticker,asOf:factors.asOf};
  }
  const [profiles,screening]=await Promise.all([getStrategyProfiles(),getFactorEvidenceScreening()]);
  if(profiles.state!=='AVAILABLE')return {state:'UNAVAILABLE',reason:profiles.reason||'PROFILES_UNAVAILABLE',profiles:[]};
  if(screening.state!=='AVAILABLE')return {state:'UNAVAILABLE',reason:screening.reason||'EVIDENCE_UNAVAILABLE',profiles:[]};
  const row=screening.rows.find(entry=>entry.ticker===ticker);
  if(!row){
   /* Auch hier der richtige Grund: ein Fonds passt nicht zu keinem
      AKTIEN-Anlagestil, weil er keine Aktie ist - nicht, weil Daten fehlen.
      Die Kennung kommt aus dem Wertpapierstamm und nicht aus einer zweiten
      Regel; ohne ihn bleibt es beim alten Grund. */
   const i=await identity(ticker).catch(()=>null);
   const fremd=nichtAktie(i);
   return fremd?{state:'UNAVAILABLE',...fremd,profiles:[]}
    :{state:'UNAVAILABLE',reason:'NOT_COVERED_BY_FACTOR_EVIDENCE',profiles:[]};
  }
  return {...StrategyMatch.evaluate(profiles.contract,row),ticker,asOf:screening.asOf};
 }
 /* DER ZUORDNUNGSWECHSEL EINES TITELS - NACHGESCHLAGEN, NICHT NACHGERECHNET.
  *
  * Die Wechsel stehen im veroeffentlichten Index, gerechnet von derselben
  * Engine und mit demselben predicateHash wie die Zuordnung selbst. Hier
  * wird deshalb nur gelesen: eine zweite Auswertung des Praedikats in der
  * Dienstschicht waere eine zweite Formulierung derselben Regel.
  *
  * Drei Antworten, nicht zwei: CHANGED nennt die Profile, NO_CHANGE sagt
  * ausdruecklich, dass sich nichts bewegt hat (auch das ist eine Antwort),
  * und null heisst, dass es keine zwei veroeffentlichten Staende gibt. */
 function assignmentChangeOf(index,ticker){
  const hist=index&&index.state==='AVAILABLE'?index.historicalEvidence:null;
  if(!hist||hist.state!=='AVAILABLE'||!Array.isArray(hist.transitions))return null;
  const label=id=>{const p=(index.profiles||[]).find(x=>x.profileId===id);return p&&p.label?p.label:id;};
  const entered=[],exited=[];
  for(const t of hist.transitions){
   const eintrag={profileId:t.profileId,label:label(t.profileId),predicateHash:t.predicateHash};
   if(Array.isArray(t.entered)&&t.entered.includes(ticker))entered.push(eintrag);
   if(Array.isArray(t.exited)&&t.exited.includes(ticker))exited.push(eintrag);
  }
  return {state:entered.length||exited.length?'CHANGED':'NO_CHANGE',
   from:hist.from,to:hist.to,entered,exited,
   isNot:['EVENT_TODAY','FORECAST','RETURN','SIGNAL'],
   note:hist.transitionNote||null};
 }
 async function getAssignmentChange(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return null;
  return assignmentChangeOf(await getStrategyIndex(),ticker);
 }
 /* Die Setup-Beobachtung eines Titels. Was hier zurueckkommt, ist die
  * Regel, die den Zustand entschieden hat, samt ihrer Bedingungen - nicht
  * ein Etikett ohne Herleitung. Der Lebenszyklus bleibt getrennt von der
  * Klassifikation: 'heute sieht es so aus' und 'der Titel steht an dieser
  * Stelle seines Verlaufs' sind zwei verschiedene Aussagen, und die
  * zweite verlangt eine geordnete Beobachtungshistorie. */
 async function getSetupObservation(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!SetupEngine||!/^[A-Z0-9.-]{1,12}$/.test(ticker))return {state:'UNAVAILABLE',reason:'INVALID_IDENTITY'};
  try{
   const key=technicalShard(ticker),shard=await compressedJSON('/quant/data/product/setup-observations-v1/'+key+'.json.gz');
   if(!SetupEngine.SHARD_SCHEMAS.includes(shard?.schemaVersion)||shard.shard!==key)return {state:'UNAVAILABLE',reason:'INVALID_SETUP_ARTIFACT'};
   const source=shard.instruments?.[ticker];
   /* Die Setup-Beobachtung ist eine Projektion ueber die technischen Bundles.
    * Fehlt der Titel dort, ist der GRUND derselbe - und er steht schon im
    * Technical-Shard. Also wird er nachgeschlagen statt ein zweites Mal
    * ermittelt: ein Leser soll nicht zwei Saetze fuer eine Ursache bekommen. */
   if(!source)return {state:'UNAVAILABLE',reason:'NOT_COVERED_BY_SETUP_OBSERVATION',
    unavailability:await technicalUnavailability(ticker)};
   const mapping={mappingVersion:shard.mappingVersion,cascade:{rules:shard.cascade}};
   const observation=SetupEngine.hydrate(source.observation,mapping);
   if(SetupEngine.publicationViolations(observation).length)return {state:'UNAVAILABLE',reason:'PUBLICATION_GATE_VIOLATED'};
   return {state:'AVAILABLE',ticker,engineVersion:shard.engineVersion,mappingVersion:shard.mappingVersion,
    approval:shard.approval,publication:shard.publication,asOf:source.asOf,dataCutoff:source.dataCutoff,
    close:source.close,levels:source.levels,previous:source.previous,
    classification:observation.classification,lifecycle:observation.lifecycle,
    matchedRule:observation.matchedRule,conditions:observation.conditions,
    /* Was einen ANDEREN Zustand ausmachen wuerde - dieselbe Kaskade,
     * dieselbe Zeile, dieselben zwei Auswertungsfunktionen. Ohne die Zeile
     * (Schema 1.0.0) bleibt das Feld null und die Oberflaeche sagt, warum:
     * eine unbeantwortbare Frage wird nicht mit einer leeren Liste
     * beantwortet. */
    cascade:source.row?SetupEngine.explainCascade(mapping,source.row,{close:source.close,previous:source.previous}):null,
    cascadeReason:source.row?null:'SETUP_ROW_NOT_IN_ARTIFACT',
    journey:shard.cascade.filter(rule=>rule.always!==true)};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* Wie breit der gemessene Markt heute getragen ist - und ausdruecklich
  * nicht, wohin er geht. Die Punkt-in-der-Zeit-Stufe ist entscheidbar und
  * wird veroeffentlicht; Uebergaenge, Hysterese und Beharrung sind
  * Aussagen ueber einen Verlauf und bleiben hinter ihrem eigenen Gate.
  *
  * Das Artefakt ist unkomprimiertes JSON und klein: sechs Anteile, ein
  * Zustand, die Regel dazu. */
 async function getMarketRegime(){
  if(!MarketRegime)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};
  try{
   const payload=await load('/quant/data/product/market-regime-v1.json');
   if(payload?.schemaVersion!=='market-regime-1.0.0')return {state:'UNAVAILABLE',reason:'INVALID_MARKET_REGIME_ARTIFACT'};
   if(MarketRegime.publicationViolations(payload).length)return {state:'UNAVAILABLE',reason:'PUBLICATION_GATE_VIOLATED'};
   return payload;
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* Dasselbe Profil, andersherum gelesen: nicht "passt diese Aktie zu
  * diesem Stil", sondern "welche Aktien passen dazu". Gleiches Praedikat,
  * gleicher predicateHash, keine zweite Formulierung.
  *
  * Zwei Nullen bleiben getrennt: ein Profil, auf das kein Titel passt,
  * ist ein Befund ueber den Markt. Ein Profil, dessen Eingabe im
  * Universum gar nicht erhoben ist, ist eine Datenluecke. Das zweite
  * traegt count null und seinen Grund, nicht die Zahl 0. */
 async function getStrategyIndex(){
  if(!StrategyMatch)return {state:'UNAVAILABLE',reason:'SOURCE_OR_METHODOLOGY_UNAVAILABLE'};
  try{
   const index=await compressedJSON('/quant/data/product/strategy-index-v1.json.gz');
   if(index?.schemaVersion!==StrategyMatch.INDEX_SCHEMA)return {state:'UNAVAILABLE',reason:'INVALID_STRATEGY_INDEX_ARTIFACT'};
   return {state:'AVAILABLE',asOf:index.asOf,universe:index.universe,
    methodologyVersion:index.methodologyVersion,evidenceNamespace:index.evidenceNamespace,
    evidenceMethodologyVersion:index.evidenceMethodologyVersion,
    historicalEvidence:index.historicalEvidence,
    profiles:(index.profiles||[]).map(p=>({profileId:p.profileId,label:p.label,plain:p.plain,
     predicateHash:p.predicateHash,conditions:p.conditions,availability:p.availability,
     count:p.count,tickers:Array.isArray(p.tickers)?p.tickers.slice():null}))};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* Dieselbe Regel, andersherum gelesen: nicht 'wo steht dieser Titel',
  * sondern 'welche Titel stehen dort'. Die Liste kommt aus der Zuordnung
  * der Kaskade und nicht aus dem Regelpraedikat allein - das Praedikat
  * einer Regel trifft mehr Titel, als die Regel zuordnet, weil eine
  * hoeher priorisierte Regel sie vorher genommen hat. Wer das Praedikat
  * direkt ausliefert, zeigt beobachtete Titel als 'beobachtet', obwohl
  * sie laengst bestaetigt sind. Ein Zustand, dessen Stufe geschlossen
  * ist, traegt hier keine Liste und keine Null, sondern seinen Grund. */
 async function getSetupScreenIndex(){
  if(!SetupEngine)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};
  try{
   const index=await compressedJSON('/quant/data/product/setup-observations-v1/screen-index.json.gz');
   if(index?.schemaVersion!==SetupEngine.SCREEN_INDEX_SCHEMA)return {state:'UNAVAILABLE',reason:'INVALID_SETUP_ARTIFACT'};
   if(index.approval?.state!=='APPROVED')return {state:'UNAVAILABLE',reason:'SETUP_MAPPING_NOT_APPROVED'};
   const states=(index.states||[]).filter(entry=>SetupEngine.STATES.includes(entry.state)).map(entry=>({
    state:entry.state,tier:entry.tier,count:entry.count,availability:entry.availability,
    /* NO_SETUP ist der Auffangzustand: er traegt kein Praedikat und
       deshalb keine Liste. Er bleibt als Zahl sichtbar, damit die
       Besetzungen zusammen das Universum ergeben. */
    rules:(entry.rules||[]).map(rule=>({ruleId:rule.ruleId,order:rule.order,screenable:rule.screenable,
     predicateHash:rule.predicateHash,plain:rule.plain,matched:rule.matched,
     tickers:Array.isArray(rule.tickers)?rule.tickers.slice():null}))
   }));
   return {state:'AVAILABLE',asOf:index.asOf,engineVersion:index.engineVersion,
    mappingVersion:index.mappingVersion,methodologyVersion:index.methodologyVersion,
    approval:index.approval,universe:index.universe,classified:index.classified,
    unclassified:index.unclassified,states};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* QUANT RADAR (quant-radar-1.2.0, Alert-Vertrag 3.0.0): was ist heute neu? Gelesen wird nur das
  * materialisierte Artefakt; jedes Ereignis wird gegen den Alert-Vertrag
  * geprueft, ein verletztes faellt heraus statt angezeigt zu werden. */
 let radarPromise=null;
 async function getQuantRadar(){
  if(!QuantRadar)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};
  if(!radarPromise)radarPromise=(async()=>{
   try{
    const r=await compressedJSON('/quant/data/product/radar-v1.json.gz');
    if(r?.schemaVersion!=='quant-radar-1.2.0'||r.engineVersion!==QuantRadar.VERSION||!validDate(r.asOf))return {state:'UNAVAILABLE',reason:'INVALID_RADAR_ARTIFACT'};
    const events=(r.events||[]).filter(e=>QuantRadar.eventViolations(e).length===0);
    const ok=new Set(events.map(e=>e.id));
    const cards=(r.cards||[]).map(c=>({...c,events:(c.events||[]).filter(e=>ok.has(e.id))})).filter(c=>c.events.length);
    return {state:'AVAILABLE',asOf:r.asOf,generatedAt:r.generatedAt,sources:r.sources,eventTypes:r.eventTypes,priorityRule:r.priorityRule,
     summary:r.summary,caveats:r.caveats,measures:r.measures,alertContract:r.alertContract||null,backtestEvidence:r.backtestEvidence||{},events,cards,dropped:(r.events||[]).length-events.length};
   }catch{radarPromise=null;return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
  })();
  return radarPromise;
 }
 /* Die Startseite liest nur die Projektion (Kennzahlen + erste Karten,
  * quant-radar-home-1.0.0, ~3 KB) statt des ganzen Radars (bis 211 KB).
  * Die Ereignisse der Karten gehen durch denselben Alert-Vertrag. */
 let radarHomePromise=null;
 async function getQuantRadarHome(){
  if(!QuantRadar)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};
  if(!radarHomePromise)radarHomePromise=(async()=>{
   try{
    const r=await compressedJSON('/quant/data/product/radar-home-v1.json.gz');
    if(r?.schemaVersion!==QuantRadar.HOME_PROJECTION_SCHEMA||r.engineVersion!==QuantRadar.VERSION||!validDate(r.asOf))return {state:'UNAVAILABLE',reason:'INVALID_RADAR_ARTIFACT'};
    const ok=new Set((r.events||[]).filter(e=>QuantRadar.eventViolations(e).length===0).map(e=>e.id));
    const cards=(r.cards||[]).map(c=>({...c,events:(c.events||[]).filter(e=>ok.has(e.id))})).filter(c=>c.events.length);
    return {state:'AVAILABLE',asOf:r.asOf,generatedAt:r.generatedAt,sources:r.sources,summary:r.summary,cardCount:r.cardCount,cards};
   }catch{radarHomePromise=null;return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
  })();
  return radarHomePromise;
 }
 /* Tageszahlen frueherer Stichtage fuer die Kacheln „Heute im Markt“ des Quant-Starts (App-Konzept 2: Balken
  * unter der Zahl). Gezaehlt wie summary im Radar-Lauf (scripts/quant/build-quant-radar.mjs): STRATEGY_MATCH_NEW
  * und NEW_52W_HIGH je Ereignis, RISK_RISING je Titel - aus den veroeffentlichten Tagessnapshots
  * radar-history/events/<Stichtag>.json.gz, nichts wird neu gemessen. Ein fehlender Tag entfaellt. */
 async function getRadarDayCounts(dates){
  const list=[...new Set((dates||[]).filter(validDate))].sort().slice(-6);
  const rows=await Promise.all(list.map(d=>compressedJSON('/quant/data/product/radar-history/events/'+d+'.json.gz').then(s=>{
   if(s?.schemaVersion!=='radar-events-snapshot-1.0.0'||s.asOf!==d||!Array.isArray(s.rows))return null;
   let newStrategyMatches=0,newHighs=0;const risk=new Set();
   for(const r of s.rows){if(r[1]==='STRATEGY_MATCH_NEW')newStrategyMatches++;else if(r[1]==='NEW_52W_HIGH')newHighs++;else if(r[1]==='RISK_RISING')risk.add(r[0]);}
   return {asOf:d,newStrategyMatches,newHighs,riskRisingTickers:risk.size};
  }).catch(()=>null)));
  return rows.filter(Boolean);
 }
 /* Radar-Karten beobachteter Titel - je Titel aus seiner Scherbe, nicht aus
  * dem ganzen Radar. Ohne Karte (heute nichts Neues) faellt der Titel weg. */
 async function getRadarCards(tickers){
  const list=[...new Set((tickers||[]).map(t=>String(t||'').toUpperCase()))].slice(0,200);
  const rows=await Promise.all(list.map(t=>radarTicker(t).catch(()=>null)));
  /* Dieselbe Karte, die getRadarCard je Titel liefert (der Radar-Lauf bricht
     bei jeder Vertragsverletzung ab, bevor er Scherben schreibt). */
  return rows.filter(r=>r&&r.state==='AVAILABLE'&&r.row.card&&(r.row.card.events||[]).length).map(r=>r.row.card);
 }
 /* Lebenszyklus und Radar-Karte EINES Titels - aus seinem Shard (~1 KB),
  * nicht aus dem ganzen Radar. */
 async function radarTicker(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return {state:'UNAVAILABLE',reason:'INVALID_IDENTITY'};
  try{const key=technicalShard(ticker),shard=await compressedJSON('/quant/data/product/radar-ticker-v1/'+key+'.json.gz');
   if(shard?.schemaVersion!=='radar-ticker-1.2.0'||shard.shard!==key||(QuantRadar&&shard.engineVersion!==QuantRadar.VERSION))return {state:'UNAVAILABLE',reason:'INVALID_RADAR_ARTIFACT'};
   const row=shard.rows?.[ticker];
   if(!row)return {state:'UNAVAILABLE',reason:'NOT_IN_SETUP_UNIVERSE',asOf:shard.asOf};
   return {state:'AVAILABLE',ticker,shard,row};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 async function getSetupLifecycle(ticker){
  const r=await radarTicker(ticker);if(r.state!=='AVAILABLE')return r;
  const l=r.row.lifecycle;
  return {state:'AVAILABLE',ticker:r.ticker,asOf:r.shard.asOf,snapshots:r.shard.snapshots,lifecycle:QuantRadar?QuantRadar.LIFECYCLE:null,
   pathTier:{state:'CLOSED',reason:'PATH_DEPENDENT_STATES_NOT_ACTIVATED'},
   current:l[0],since:l[1],sinceIsLowerBound:l[2]===1,previous:l[3],previousAsOf:l[4]};
 }
 /* Die Radar-Karte eines Titels (oder null: heute nichts Neues). */
 async function getRadarCard(ticker){
  const r=await radarTicker(ticker);if(r.state!=='AVAILABLE')return r;
  return {state:'AVAILABLE',ticker:r.ticker,radarAsOf:r.shard.radarAsOf,card:r.row.card||null};
 }
 /* Verfolgung eines beobachteten Titels: Zustand jetzt und davor, seit wann,
  * Ausloeser, Invalidierung, naechste Bedingung, Evidenzstand. */
 async function getSignalTracking(ticker){
  const r=await radarTicker(ticker);if(r.state!=='AVAILABLE')return r;
  if(!r.row.tracking)return {state:'UNAVAILABLE',reason:'TRACKING_NOT_MATERIALIZED'};
  return {state:'AVAILABLE',ticker:r.ticker,radarAsOf:r.shard.radarAsOf,...r.row.tracking,events:(r.row.card&&r.row.card.events)||[]};
 }
 /* Existing Quant entry point; private implementation is never bundled into the UI.
    Future UI adapters must call an authorized server transport, never a raw store. */
 const getRealBacktest=options.realBacktestPreview?.enabled===true&&options.realBacktestPreview.audience==='INTERNAL_REVIEW'&&options.realBacktestStore&&typeof module!=='undefined'&&module.exports&&typeof require==='function'
  ? require('./real-backtest-service.cjs').create({options,identity,config,permission,identityModel}).getRealBacktest
  : async()=>({state:'UNAVAILABLE',reason:'REAL_BACKTEST_PREVIEW_DISABLED',certification:'NOT_CERTIFIED',productionApproved:false});
 /* BACKTEST: Signal- und Setup-Studie, Bestandsaufnahme je Art. Jede
  * Studie wird gegen die Vertrauensregel der Engine geprueft; verletzt sie
  * sie, wird sie nicht gezeigt. */
 const backtestCache={};
 async function getBacktest(kind){
  const files={signal:'/quant/data/product/signal-backtest-v1.json',setup:'/quant/data/product/setup-backtest-v1.json',readiness:'/quant/data/product/backtest-readiness-v2.json',
   certification:'/quant/data/product/backtest-certification-v1.json',outcomes:'/quant/data/product/setup-outcomes-v1.json',
   research:'/quant/data/product/backtest-research-v1.json'};
  if(!files[kind])return {state:'UNAVAILABLE',reason:'UNKNOWN_BACKTEST_KIND'};
  if(!backtestCache[kind])backtestCache[kind]=(async()=>{
   try{const s=await load(files[kind]);
    if(kind==='readiness')return s?.schemaVersion==='backtest-readiness-2.0.0'?{state:'AVAILABLE',...s}:{state:'UNAVAILABLE',reason:'INVALID_BACKTEST_ARTIFACT'};
    /* Backtest-Forschung (Zusatzmethoden der Pruefffaelle): nur als interne Forschung, nie oeffentlich, nie zertifiziert. */
    if(kind==='research')return /^backtest-research-1\.[0-3]\.0$/.test(s?.schemaVersion||'')&&s.display&&(s.audience==='INTERNAL'?s.display.public===false:s.audience==='PUBLIC'&&s.display.public===true)&&s.productionApproved===false&&Array.isArray(s.cases)?{state:'AVAILABLE',...s}:{state:'UNAVAILABLE',reason:'INVALID_BACKTEST_ARTIFACT'};
    if(kind==='outcomes')return s?.schemaVersion==='setup-outcomes-1.0.0'&&s.source&&s.source.reconstructed===false?{state:'AVAILABLE',...s}:{state:'UNAVAILABLE',reason:'INVALID_BACKTEST_ARTIFACT'};
    if(kind==='certification'){const Cx=g.VUBacktestCertification||(typeof module!=='undefined'&&module.exports?require('../engines/backtest-certification.js'):null);
     if(!Cx)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};const e=Cx.certificationViolations(s);return e.length?{state:'UNAVAILABLE',reason:'CERTIFICATION_CONTRACT_VIOLATED',errors:e}:{state:'AVAILABLE',...s};}
    const SB=SignalBacktest||g.VUSignalBacktest;if(!SB)return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};
    const errors=SB.studyViolations(s);
    return errors.length?{state:'UNAVAILABLE',reason:'BACKTEST_CONTRACT_VIOLATED',errors}:{state:'AVAILABLE',...s};
   }catch{backtestCache[kind]=null;return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
  })();
  return backtestCache[kind];
 }
 /* Stand der vier Evidenzarten - veroeffentlicht oder mit gemessenen Gates. */
 async function getEvidenceStatus(){
  try{const s=await load('/quant/data/product/evidence-status-v1.json');
   if(s?.schemaVersion!=='evidence-status-1.0.0'||!Array.isArray(s.kinds))return {state:'UNAVAILABLE',reason:'INVALID_EVIDENCE_STATUS'};
   return {state:'AVAILABLE',...s};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* VU Pattern Match. Welche der vorregistrierten Muster dieser Titel
  * heute erfuellt - und was die Muster in der Grundgesamtheit gezeigt
  * haben. Die Zahlen gehoeren dem Muster, nicht dem Titel: sie werden
  * nicht dadurch zu einer Aussage ueber ihn, dass sie neben seinem Namen
  * stehen. Deshalb traegt jede Zeile die Verlustseite und die Asymmetrie
  * neben dem Lift, und der Kopf traegt die Vorbehalte der Studie. */
 /* WARUM DIESER TITEL KEINEN MUSTERVERGLEICH HAT.
  *
  * Der Grund steht im selben Shard, gerechnet vom Produzenten: 737 Titel
  * haben eine kuerzere Wochenreihe als die vorregistrierten 104 Wochen, 567
  * gar keine, zwei keine messbaren Merkmale. Fehlt der Block (aelteres
  * Artefakt), gibt dieser Leser null zurueck und die Oberflaeche sagt so viel
  * wie vorher - kein Raten. */
 function patternUnavailability(shard,ticker){
  if(!shard||shard.unavailableSchemaVersion!=='pattern-unavailable-1.0.0')return null;
  const entry=shard.unavailable&&shard.unavailable[ticker];
  if(!entry||typeof entry.reason!=='string'||!entry.reason)return null;
  const weeks=Number.isFinite(entry.weeks)?entry.weeks:null;
  const required=Number.isFinite(entry.requiredWeeks)?entry.requiredWeeks:null;
  /* Eine Forderung, die die vorhandene Zahl nicht uebersteigt, wuerde den Satz
   * zum Widerspruch machen - dann lieber nur der Grund. */
  return {reason:entry.reason,weeks,
   requiredWeeks:required!==null&&weeks!==null&&required<=weeks?null:required,
   schemaVersion:'pattern-unavailable-1.0.0'};
 }
 async function getPatternMatch(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return {state:'UNAVAILABLE',reason:'INVALID_IDENTITY'};
  try{
   const key=technicalShard(ticker),shard=await compressedJSON('/quant/data/product/pattern-match-v1/'+key+'.json.gz');
   if(shard?.schemaVersion!=='pattern-match-1.0.0'||shard.shard!==key)return {state:'UNAVAILABLE',reason:'INVALID_PATTERN_MATCH_ARTIFACT'};
   const source=shard.instruments?.[ticker];
   if(!source)return {state:'UNAVAILABLE',reason:'NOT_COVERED_BY_PATTERN_MATCH',
    unavailability:patternUnavailability(shard,ticker)};
   const holds=new Set(source.holds),unmeasurable=new Set(source.unmeasurable);
   const rows=shard.findings.map(finding=>{
    const terms=finding.terms.map((term,index)=>({...term,id:(finding.id.split('+')[index]||finding.id)}));
    const ids=finding.id.split('+');
    const state=ids.some(id=>unmeasurable.has(id))?'NOT_MEASURABLE':(ids.every(id=>holds.has(id))?'HOLDS':'DOES_NOT_HOLD');
    return {...finding,terms,state};
   });
   /* DREI ZUSTAENDE, UND DER DRITTE GEHOERT NICHT IN DEN NENNER.
    *
    * Gemessen am 25.09.2026 ueber 5.569 Titel: 3.471 haben Muster, die
    * fuer sie nicht messbar sind, und 1.494 davon 181 von 250 - das sind
    * die Titel ohne Fundamentaldaten. Die Flaechen schrieben trotzdem
    * "X von 250 geprueften Mustern". Ein Leser schliesst daraus, 221
    * Muster seien geprueft worden und lagen nicht vor; geprueft wurden
    * 69. Dieselbe Verwechslung wie beim Anlagestil, an einer anderen
    * Stelle: nicht messbar ist kein Befund. */
   const nichtMessbar=rows.filter(row=>row.state==='NOT_MEASURABLE');
   return {state:'AVAILABLE',ticker,asOf:source.asOf,hasFundamentals:source.hasFundamentals,
    horizon:shard.horizon,horizonMonths:shard.horizonMonths,winnerMinReturn:shard.winnerMinReturn,
    lossThreshold:shard.lossThreshold,baseRate:shard.baseRate,caveats:shard.caveats,
    withheld:shard.withheld,studies:shard.studies,
    holds:rows.filter(row=>row.state==='HOLDS'),
    notHolding:rows.filter(row=>row.state==='DOES_NOT_HOLD'),
    notMeasurable:nichtMessbar,
    /* Was wirklich beantwortet werden konnte, als Zahl - damit keine
     * Flaeche sie selbst zusammenrechnet und dabei eine andere Antwort
     * bekommt als die naechste. */
    coverage:{registered:rows.length,measurable:rows.length-nichtMessbar.length,
     notMeasurable:nichtMessbar.length,
     reason:nichtMessbar.length?(source.hasFundamentals?'FEATURE_NOT_MEASURABLE':'NO_FUNDAMENTALS'):null},
    others:rows.filter(row=>row.state!=='HOLDS')};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* WARUM EIN PAPIER KEINE AKTIENANALYSE HAT: WEIL ES KEINE AKTIE IST.
  *
  * Owner-Entscheidung vom 28.09.2026. Der Materialisierer laesst diese Zeilen
  * ausdruecklich weg (145 Titel: 136 ETFs, 9 Vorzugspapiere, alle mit dem
  * Namen als Beleg). Ohne diese Abfrage sagte die Seite dann "gehoert zum
  * Produktuniversum, erfuellt aber die Datenanforderungen der Faktor-Methodik
  * derzeit nicht" - ein Datenmangel, wo eine Gattungsentscheidung steht. Das
  * Woerterbuch verlangt fuer zwei Lagen zwei Texte, und "derzeit" waere hier
  * zudem falsch: an einem Rentenfonds aendert sich das nie.
  *
  * Der Stamm ist die Grundlage, nicht eine zweite Regel - dieselbe Bedingung
  * wie im Materialisierer und im Wertpapierstamm. */
 /* Die Bedingung selbst steht in der Klassifikations-Engine und wird hier
    GELESEN. Vorher stand sie als zwei eigene Listen in dieser Datei - und die
    Uebersicht, die diese Datei nicht an dieser Stelle durchlaeuft, wusste
    nichts davon. */
 function nichtAktie(i){
  const belegt=Classification.provenNonEquity(i);
  if(!belegt)return null;
  return {reason:'NOT_AN_EQUITY_LISTING',securityType:belegt.securityType,
   securityTypeBasis:belegt.securityTypeBasis,name:(i&&i.companyName)||null};
 }
 /* STUFE = POSITION (factor-band-2.0.0). Ein Artefakt ab 2.0.0 traegt die
  * Position je Faktor. Ein aelteres (vor dem ersten Lauf nach dem Wechsel)
  * traegt sie nicht - dann wird sie hier mit DERSELBEN Zaehlung
  * (FactorEvidence.positionOf) aus dem Screening-Artefakt desselben Stichtags
  * gezaehlt: dieselben veroeffentlichten Werte, dieselbe Menge. Weicht der
  * Stichtag ab, gibt es keine Position und keine Stufe - nichts Geratenes. */
 let bandDistPromise=null;
 async function withBandPositions(record,shard){
  if(!record||!record.factors)return record;
  const fehlt=FactorEvidence.FACTOR_ORDER.some(id=>{const f=record.factors[id];return f&&f.state==='AVAILABLE'&&typeof f.position!=='number';});
  if(!fehlt)return record;
  if(!bandDistPromise)bandDistPromise=getFactorEvidenceScreening().then(sc=>{
   if(!sc||sc.state!=='AVAILABLE')return null;
   const out={asOf:sc.asOf,byId:{}};
   for(const id of FactorEvidence.FACTOR_ORDER)out.byId[id]=sc.rows.map(r=>r[FactorEvidence.NAMESPACE+'.'+id]).filter(v=>typeof v==='number'&&Number.isFinite(v)).sort((a,b)=>a-b);
   return out;
  }).catch(()=>null);
  const dist=await bandDistPromise;
  if(!dist||dist.asOf!==(shard&&shard.asOf))return record;
  const factors={};
  for(const id of Object.keys(record.factors)){
   const f=record.factors[id],sorted=dist.byId[id];
   factors[id]=f&&f.state==='AVAILABLE'&&typeof f.position!=='number'&&sorted
    ?Object.assign({},f,{position:FactorEvidence.positionOf(sorted,f.score),positionUniverse:sorted.length}):f;
  }
  return Object.assign({},record,{factors});
 }
 async function getFactorEvidence(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return {state:'UNAVAILABLE',reason:'INVALID_IDENTITY'};
  const i=await identity(ticker);
  if(!i)return {state:'UNAVAILABLE',reason:'NOT_IN_PRODUCT_UNIVERSE'};
  const fremd=nichtAktie(i);
  if(fremd)return {state:'UNAVAILABLE',...fremd};
  try{
   const key=technicalShard(ticker),shard=await compressedJSON('/quant/data/product/factor-evidence-v1/'+key+'.json.gz');
   if(!FactorEvidence.validShard(shard,key))return {state:'UNAVAILABLE',reason:'INVALID_FACTOR_EVIDENCE_ARTIFACT'};
   noteCoverage(shard);
   const source=shard.securities?.[ticker];
   if(!source)return {state:'UNAVAILABLE',reason:'NOT_COVERED_BY_FACTOR_EVIDENCE'};
   const violations=FactorEvidence.publicationViolations(source);
   if(violations.length)return {state:'UNAVAILABLE',reason:'PUBLICATION_GATE_VIOLATED'};
   const record=await withBandPositions(FactorEvidence.hydrate(source,shard),shard);
   /* Kein Kuerzel als Name - dieselbe Regel wie in ohneErfundenenNamen, hier
      an der Quelle, weil die Quant-Ansicht diesen Namen als Ueberschrift
      setzt. Gemessen betraf das 6 von 977 Titeln einer Probe. */
   return {state:'AVAILABLE',ticker,name:i.companyName&&i.companyName!==ticker?i.companyName:null,
    nameReason:i.companyName&&i.companyName!==ticker?null:KEIN_NAME_GRUND,
    methodologyVersion:shard.methodologyVersion,derivedFrom:shard.derivedFrom,
    asOf:record.asOf,dataCutoff:record.dataCutoff,priceBasis:record.priceBasis,
    /* Kursstaerke und Anlegerrendite nebeneinander - die beiden Fragen,
       die Option C getrennt haelt. Fehlt die Anlegerrendite im Artefakt
       (Bestand vor quant-v2.1.0), steht das da statt einer leeren
       Zahl. */
    returnBasis:record.returnBasis||null,
    investorReturn:record.investorReturn
     ?{state:record.investorReturn.state,reason:record.investorReturn.reason||null,
       returns:record.investorReturn.returns||{},return12M1M:record.investorReturn.return12M1M??null}
     :{state:'UNAVAILABLE',reason:'NOT_IN_THIS_METHODOLOGY_VERSION',returns:{},return12M1M:null},
    fundamentalsAsOf:record.fundamentalsAsOf,fundamentalsAvailableAt:record.fundamentalsAvailableAt,
    /* NACH WELCHER METHODIK GERECHNET WURDE.
     *
     * Ohne dieses Feld wechselte die Methodik lautlos: WSBCO zeigt die
     * Eigenkapitalquote mit Gewicht 0,30, AAPL dieselbe Kennzahl mit 0,15 -
     * dieselbe Beschriftung, eine andere Vorlage, und kein Wort dazu.
     * Gemessen betrifft das 974 Titel. Und wo der Boersenwert bewusst
     * zurueckgehalten wird, soll die Seite den Grund nennen koennen statt
     * nur eine Leerstelle zu zeigen. */
    template:record.template||null,
    marketCapReason:record.marketCapReason||null,
    marketCapPriceSource:record.marketCapPriceSource||null,
    issuerListings:record.issuerListings||null,
    marketCap:record.marketCap,peer:record.peer,dataQuality:record.dataQuality,
    publication:shard.publication,composite:record.composite,
    /* Gesamtwert (vu-profile-mean-1.0.0): Durchschnitt der Profilwerte, eigenes Feld; composite bleibt WITHHELD. */
    profileMean:record.profileMean||null,weighted:record.weighted||null,
    factors:FactorEvidence.ordered(record),
    summary:FactorEvidence.summarySentence(record),
    change:ChangeEngine.hydrate(record.change),
    changeHeadline:ChangeEngine.headline(ChangeEngine.hydrate(record.change))};
  }catch{return {state:'UNAVAILABLE',reason:'SOURCE_MISSING'};}
 }
 /* Die Auswertung EINES Titels: im Release ein Ausschnitt je Ticker (im Aufbau
  * des Scherbens, auf diesen Titel beschnitten; scripts/vu2/build-release.mjs,
  * technicalTickerDocs), sonst - lokal, alter Stand - der Scherben mit allen
  * Titeln der zwei Zeichen. Beide tragen Kopf und Titelobjekte unveraendert;
  * die Pruefungen der Leser (Schema, Scherbenschluessel, Kennung) bleiben. */
 const technicalDocs=new Map();
 function technicalDoc(ticker){
  if(technicalDocs.has(ticker))return technicalDocs.get(ticker);
  const shardPath='/quant/data/product/technical-signals-v1/'+technicalShard(ticker)+'.json.gz';
  const doc=(/^[A-Z0-9.-]{1,12}$/.test(ticker)?compressedJSON('/quant/data/product/technical-signals-v1/by-ticker/'+ticker+'.json.gz').catch(()=>compressedJSON(shardPath)):compressedJSON(shardPath));
  technicalDocs.set(ticker,doc);doc.catch(()=>technicalDocs.delete(ticker));
  return doc;
 }
 async function materializedTechnical(ticker,securityId){
  const key=technicalShard(ticker),shard=await technicalDoc(ticker),source=shard?.instruments?.[ticker];
  if(shard?.schemaVersion!=='technical-product-artifact-1.0.0'||shard.shard!==key||!source||source.schemaVersion!==shard.schemaVersion||source.instrumentId!==ticker||source.securityId!==securityId)throw Error('INVALID_TECHNICAL_PRODUCT_ARTIFACT');
  return source;
 }
 async function technicalSource(ticker,securityId){try{return await materializedTechnical(ticker,securityId);}catch{return load('/quant/data/technical/instruments/'+ticker+'.json');}}
 /* WARUM DIESER TITEL KEINE KURSSTRUKTUR HAT.
  *
  * Der Grund steht seit dem Lauf vom 25.09.2026 im selben Shard, den die
  * Seite fuer diesen Titel ohnehin laedt - in einem eigenen Block mit
  * eigener Version, damit der Bundle-Vertrag Byte fuer Byte bleibt, was er
  * war. Fehlt der Block (aeltere Materialisierung), gibt dieser Leser
  * null zurueck und die Oberflaeche sagt genau so viel wie vorher.
  *
  * Gemessen: 990 Titel haben zu wenig Historie (COOL: 20 Bars, notiert
  * seit sechs Wochen), 208 liegen mit ihrem Fenster ausserhalb der
  * Kalenderdeckung, einer hat keine Reihe. */
 /* WIE WEIT DIE AUSWERTUNG HINTER DEM KURS LIEGT.
  *
  * Gemessen am 25.09.2026: die Kursstruktur der Produktartefakte endet am
  * 2026-09-10, der letzte veroeffentlichte Kursstand am 2026-09-24 - zehn
  * Handelstage, bei 5.646 von 5.676 Titeln dieselben zehn. Ursache ist die
  * Ablage, aus der die Materialisierung liest (siehe Orchestrator-State);
  * bis die behoben ist, darf die Oberflaeche nicht zwei Staende
  * nebeneinander zeigen, als waeren sie einer.
  *
  * Gerechnet mit `freshness.js#lagSessions`, also mit demselben
  * Sitzungsbegriff wie die Kursfrische - nicht mit einer zweiten
  * Formulierung davon. Ohne Kalender oder ohne eines der beiden Daten gibt
  * es keine Zahl und damit keine Aussage. */
 /* Der veroeffentlichte Kursstand DIESES Titels - gelesen aus derselben
  * Reihe, die die Aktienseite zeichnet, damit die verglichene Zahl die ist,
  * die der Leser daneben sieht. `stock.asOf` taugt dafuer nicht: es traegt
  * den Stand der Geschaeftszahlen (AMD 2026-09-08, ASML null). */
 async function publishedPriceAsOf(securityId){
  if(!/^[A-Za-z0-9_-]+$/.test(String(securityId||'')))return null;
  try{const series=await load('/quant/data/market/discover-series/'+securityId+'.json');
   return series&&series.status==='CALCULATED'&&validDate(series.asOf)?series.asOf:null;}catch{return null;}
 }
 async function analysisLag(analysisAsOf,priceAsOf){
  if(!Freshness||!validDate(analysisAsOf)||!validDate(priceAsOf)||analysisAsOf>=priceAsOf)return null;
  let calendar=null;
  try{calendar=await load('/quant/config/market-calendar.json');}catch{return null;}
  const sessions=Freshness.lagSessions(analysisAsOf,priceAsOf,calendar);
  return sessions>0?{analysisAsOf,priceAsOf,lagSessions:sessions,
   contract:'freshness-contract-1.0.0'}:null;
 }
 /* Zwei Fassungen, ein Leser: 1.1.0 bringt zwei Gruende mehr und ein
  * optionales `detail`, an denselben Schluesseln. Eine Liste statt einer
  * Gleichheit - und keine offene Praefixpruefung, sonst laese dieser Weg
  * auch eine Fassung, die es noch nicht gibt. */
 const TECHNICAL_UNAVAILABLE_SCHEMAS=['technical-unavailable-1.0.0','technical-unavailable-1.1.0'];
 async function technicalUnavailability(ticker){
  try{const key=technicalShard(ticker),shard=await technicalDoc(ticker);
   if(!shard||shard.shard!==key||TECHNICAL_UNAVAILABLE_SCHEMAS.indexOf(shard.unavailableSchemaVersion)<0)return null;
   const entry=shard.unavailable&&shard.unavailable[ticker];
   if(!entry||typeof entry.reason!=='string'||!entry.reason)return null;
   const bars=Number.isFinite(entry.bars)?entry.bars:null,required=Number.isFinite(entry.requiredBars)?entry.requiredBars:null;
   /* Eine Forderung, die die vorhandene Zahl nicht uebersteigt, wuerde den
    * Satz zum Widerspruch machen - dann lieber nur der Grund. */
   return {reason:entry.reason,bars,requiredBars:required!==null&&bars!==null&&required<=bars?null:required,
    detail:entry.detail&&typeof entry.detail==='object'?entry.detail:null,
    schemaVersion:shard.unavailableSchemaVersion};
  }catch{return null;}
 }
 /* DIE UEBERSICHT SOLL SAGEN, WER DAS IST UND WAS ES KOSTET.
  *
  * Gemessen am 26.09.2026 an der gebauten Liste: von 6.875 Zeilen trugen
  * FUENF einen Kurs (die Paneltitel) und KEINE einen Namen - das Feld traegt
  * den Ticker, weshalb die Zeile ihn zweimal schrieb ("A | A"). Beides ist
  * veroeffentlicht, lag aber nur je Titel in eigenen Dateien: 646
  * Namensshards und 6.487 Kursreihen. Eine Liste kann das nicht laden.
  *
  * Deshalb liest sie EIN verdichtetes Verzeichnis (99 KB gzip), das der
  * Materialisierungslauf aus genau diesen Quellen schreibt. Kein zweiter
  * Kurs und keine zweite Namensquelle: fuer die fuenf Paneltitel stimmt der
  * letzte Punkt der Reihe auf den Cent mit dem Panelkurs ueberein, und die
  * Aktienseite zeichnet dieselbe Reihe.
  *
  * Fehlt das Verzeichnis, bleibt die Liste genau so, wie sie vorher war. */
 /* Zwei Fassungen, ein Leser: 1.1.0 bringt den Bewertungsgrund und die Zahl
  * der notierten Zeilen mit, an denselben Schluesseln. Eine Liste statt einer
  * Gleichheit, damit ein aelteres Artefakt weiter gelesen wird - und keine
  * offene Praefixpruefung, sonst laese dieser Weg auch eine Fassung, die es
  * noch nicht gibt. */
 const UNIVERSE_LIST_SCHEMAS=['universe-list-1.0.0','universe-list-1.1.0','universe-list-1.2.0','universe-list-1.3.0'];
 let universeList=null;
 async function universeIndex(){
  if(universeList!==null)return universeList;
  try{const d=await compressedJSON('/quant/data/product/universe-list-v1.json.gz');
   if(!d||UNIVERSE_LIST_SCHEMAS.indexOf(d.schemaVersion)<0||!Array.isArray(d.entries))throw Error('contract');
   const byTicker={};
   for(const e of d.entries)if(e&&typeof e.s==='string')byTicker[e.s]=e;
   universeList={generatedAt:d.generatedAt,coverage:d.coverage||null,byTicker};
  }catch{universeList={generatedAt:null,coverage:null,byTicker:{}};}
  return universeList;
 }
 /* Der Verzeichniseintrag EINES Titels. Im Release liegt je Master.shardKey ein
  * Ausschnitt der Liste (unveraenderte Eintraege, scripts/vu2/build-release.mjs,
  * universeListViews): wenige KB statt 126 KB gzip. Ohne Ausschnitt - lokal,
  * alter Stand - die volle Liste. Ist die Liste schon geladen, gilt sie. Wie
  * universeIndex gewinnt bei doppeltem Kuerzel der letzte Eintrag. */
 async function universeEntry(ticker){
  if(universeList!==null)return universeList.byTicker[ticker];
  const key=Master.shardKey(ticker);
  try{
   const part=await load('/quant/data/product/universe-list-shards/'+key+'.json');
   if(!part||part.shard!==key||UNIVERSE_LIST_SCHEMAS.indexOf(part.schemaVersion)<0||!Array.isArray(part.entries))throw Error('contract');
   let hit;for(const e of part.entries)if(e&&e.s===ticker)hit=e;
   return hit;
  }catch{return (await universeIndex()).byTicker[ticker];}
 }
 /* EIN KUERZEL IST KEIN FIRMENNAME.

    Gemessen am 28.09.2026: 18 Titel trugen im Dienst ihr Kuerzel als Namen
    ("BNRG" hiess "BNRG"). Die Namensschicht sagt dazu genau, warum:
    `PROVIDER_HAS_NO_NAME`, neuer Versuch ab 2026-10-14. Ein Kuerzel als Name
    ist keine Luecke, sondern eine falsche Aussage - die Oberflaechen fangen
    sie heute einzeln ab ("Firmenname nicht veroeffentlicht"), und jede neue
    Flaeche muesste dieselbe Sonderregel kennen. Die Regel gehoert deshalb in
    den Dienst: kein Name, dafuer ein Grund. */
 const KEIN_NAME_GRUND='PROVIDER_HAS_NO_NAME';
 /* EIN ZURUECKGEHALTENER NAME IST KEIN FEHLENDER.
    Unter den Kuerzeln des Registers quant/config/ticker-reuse-quarantine.json handelt heute ein
    anderes Wertpapier; das Verzeichnis haelt den Namen der alten Gesellschaft deshalb zurueck
    (ic = TICKER_REUSE, kein n). Der Anbieter HAT einen Namen - nur nicht fuer dieses Papier.
    Gemessen am 03.11.2026: 9 Titel trugen dafuer PROVIDER_HAS_NO_NAME, eine falsche Begruendung. */
 const NAME_ZURUECKGEHALTEN='TICKER_REUSE_NAME_WITHHELD';
 function nameZurueckgehalten(entry){return !!entry&&entry.ic==='TICKER_REUSE'&&!entry.n;}
 function ohneErfundenenNamen(row){
  if(row&&row.name&&row.ticker&&row.name===row.ticker){row.name=null;if(!row.nameReason)row.nameReason=KEIN_NAME_GRUND;}
  return row;
 }

 /* Ergaenzt eine Zeile um Namen und Kurs - und ueberschreibt NICHTS, was
    schon einen Wert hat. Ein Kurs, dessen Datum in der Zukunft liegt oder
    dessen Eintrag zu einem anderen Titel gehoert, wird nicht uebernommen. */
 function mitVerzeichnis(row,entry){
  if(!row||!entry||entry.s!==row.ticker)return row;
  /* Der Name des Stamms gilt AUCH gegen einen bereits gesetzten - er ist die
     Identitaetsquelle, und die Panelzeile traegt denselben Namen in Versalien
     ("JPMORGAN CHASE & CO"). Alles andere in dieser Funktion ergaenzt nur. */
  if(entry.n)row.name=entry.n;
  else if(nameZurueckgehalten(entry)){row.name=null;row.nameReason=NAME_ZURUECKGEHALTEN;}
  /* EIN KURS OHNE STICHTAG IST EINE UNDATIERTE ZAHL.
     Gemessen am 28.09.2026: fuenf Titel - genau die mit einer Panelzeile,
     darunter AAPL, MSFT, NVDA und JPM - trugen `price` ohne `asOf`, waehrend
     6.477 ihn tragen. Die Zeile selbst hatte ein Datum, die Kopfzahl also
     auch; unsichtbar war es nicht, aber ungleich - und eine Flaeche, die
     `price.asOf` liest, haette bei den vier prominentesten Titeln nichts
     gefunden. Datiert wird nur, wenn der Kurs derselbe ist: ein fremdes Datum
     an einer fremden Zahl waere der schwerere Fehler. */
  if(row.price&&row.price.state==='AVAILABLE'&&!row.price.asOf&&entry.d&&
     Number.isFinite(entry.c)&&Number.isFinite(row.price.value)&&Math.abs(entry.c-row.price.value)<=0.005){
   row.price={...row.price,asOf:entry.d};
  }
  if(entry.t&&!row.securityType)row.securityType=entry.t;
  /* Auf WIE VIELEN Handelstagen der Faktorlauf gerechnet hat. Nur damit kann
   * eine Seite sagen "fuer diese Auswertung werden 252 Handelstage gebraucht,
   * aktuell liegen 187 vor" - gemessen betrifft dieser Satz 784 der 786 Titel
   * ohne einen einzigen Faktorwert. Die Bar-Zahl der Kapazitaetsdatei ist eine
   * andere Groesse und weicht in allen 6.441 Faellen ab; sie waere hier eine
   * falsche Zahl in einem richtigen Satz. */
  if(Number.isFinite(entry.b)&&!Number.isFinite(row.factorBars))row.factorBars=entry.b;
  /* Was die Faktorschicht ueber die Bewertung DIESER Notierung entschieden
     hat. Die Zeile traegt es mit, damit keine zweite Schicht eine Zahl nennt,
     die die erste ausdruecklich zurueckhaelt. */
  if(entry.v&&!row.marketCapReason)row.marketCapReason=entry.v;
  /* BELEGT KEINE AKTIE: DIE LISTE SAGT ES JETZT AUCH.
     Gemessen am 28.09.2026 fuehrte die Uebersicht 145 Fonds, Optionsscheine
     und Vorzugspapiere mit `factorState = AVAILABLE`, waehrend dieselbe
     Anwendung auf der Aktienseite "keine Aktie" sagte - zwei Aussagen ueber
     denselben Titel. Kurs, Kursverlauf und die Kursstatistiken bleiben: sie
     kommen aus der Reihe und nicht aus einer Unternehmensbewertung. Was
     entfaellt, ist die Behauptung einer Aktienauswertung. */
  if(entry.ne){row.factorState='UNAVAILABLE';row.factorReason='NOT_AN_EQUITY_LISTING';
   if(row.capabilities)row.capabilities={...row.capabilities,factors:false,fundamentals:false};}
  if(Number.isFinite(entry.il)&&!Number.isFinite(row.issuerListings))row.issuerListings=entry.il;
  /* WO ZWEI QUELLEN VERSCHIEDENE GESELLSCHAFTEN NENNEN.
     Gemessen: 310 Kuerzel im Verzeichnis. Die Angabe wird mitgefuehrt und
     nicht entschieden - eine Oberflaeche soll sagen koennen, dass die
     Zuordnung unsicher ist, statt eine von zwei Gesellschaften zu behaupten. */
  if(entry.ic&&!row.identityConflict)row.identityConflict={kind:entry.ic,alternativeName:entry.ia||null,
   contract:'company-naming-1.0.0'};
  const heute=new Date().toISOString().slice(0,10);
  if(!Number.isFinite(row.price&&row.price.value)&&Number.isFinite(entry.c)&&entry.c>0
     &&validDate(entry.d)&&entry.d<=heute&&(!row.price||row.price.reason!=='DISPLAY_NOT_PERMITTED')){
   row.price={value:entry.c,unit:entry.u||'USD',state:'AVAILABLE',
    basis:'PUBLISHED_CLOSE_FROM_SERIES',asOf:entry.d};
  }else if(!Number.isFinite(row.price&&row.price.value)&&!Number.isFinite(entry.c)
     &&(!row.price||row.price.reason==='NO_PUBLISHED_PRICE_LEVEL')){
   /* Das Verzeichnis HAT nach einer Reihe gesehen und keine gefunden. Dann
      sagt die Liste dasselbe wie die Aktienseite und nicht etwas Eigenes -
      zwei Namen fuer denselben Befund sind zwei Befunde fuer einen Leser. */
   row.price={value:null,unit:'USD',state:'UNAVAILABLE',reason:'NO_PUBLISHED_PRICE_SERIES'};
  }
  return row;
 }
 /* DREI WEGE ZU EINER BEWERTUNG, UND NUR EINER HIELT SICH AN DIE SEMANTIK.
  *
  * Gemessen am 26.09.2026: von den 465 Titeln, deren Boersenwert M34
  * ausdruecklich zurueckhaelt, zeigten 266 drei Zeilen tiefer doch ein
  * Kurs-Gewinn- oder Kurs-Umsatz-Verhaeltnis - GOOGL 17,27 und 9,32, T 8,4
  * und 1,52, JPM eine Ertragsrendite von 4,62 Prozent aus einem Boersenwert
  * von 1.408 Mrd. Die Faktorschicht sagte "wird bewusst zurueckgehalten,
  * weil die Aktienzahl dem Unternehmen und nicht dieser Notierung gilt", und
  * die Kennzahlenschicht nannte genau die Zahl, die daraus entsteht. Fuer
  * einen Leser widersprechen sich die beiden Saetze, und einer davon ist die
  * Semantik, die als verbindlich gilt.
  *
  * Also faellt die Bewertung hier geschlossen - in derselben Form, die diese
  * Schicht fuer eine fehlende Freigabe schon kennt: Wert null, Zustand
  * UNAVAILABLE, Grund dabei. Das kostet Deckung (266 Titel, bis zu drei
  * Kennzahlen je Titel) und ist der ausdruecklich gewaehlte Preis:
  * Korrektheit vor Reichweite.
  *
  * NICHT betroffen ist NO_PIT_SHARE_COUNT (801 Titel). Dort fehlt der
  * Faktorschicht ein zeitpunktsicherer Anteilsbestand; das ist eine andere
  * Aussage als "die vorhandene Zahl gilt nicht fuer diese Zeile", und eine
  * Zahl auf anderer Grundlage ist keine Fehlzuordnung. */
 const VALUATION_WITHHELD_REASONS=['SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING','SHARE_COUNT_NOT_OUTSTANDING','REPORTING_CURRENCY_NOT_LISTING_CURRENCY','SHARE_COUNT_SCALE_SUSPECT'];
 function withholdValuation(stock){
  if(!stock||VALUATION_WITHHELD_REASONS.indexOf(stock.marketCapReason)<0)return stock;
  const grund=stock.marketCapReason;
  const gesperrt=FundamentalInputs.MARKET_CAP_DEPENDENT_PRODUCT_METRICS;
  for(const key of gesperrt){
   if(stock[key]&&typeof stock[key]==='object'&&'value' in stock[key])
    stock[key]={value:null,unit:stock[key].unit||null,state:'UNAVAILABLE',reason:grund};
  }
  if(stock.consumerMetrics&&typeof stock.consumerMetrics==='object'){
   /* Die Rohwerte des Konsum-Exports bleiben als Objekt erhalten, aber ohne
      die Zahlen, die an der Zuordnung haengen - sonst liest eine Flaeche sie
      am Modell vorbei wieder auf. */
   for(const key of ['f_pe','f_ps','f_fcfYield'])if(key in stock.consumerMetrics)stock.consumerMetrics[key]=null;
  }
  if(stock.quant&&Array.isArray(stock.quant.families)){
   for(const family of stock.quant.families)for(const item of (family.metrics||[])){
    if(gesperrt.indexOf(item.metricId)>=0&&item.value!==null){item.value=null;item.state='UNAVAILABLE';item.reason=grund;}
   }
  }
  stock.valuationWithheld={reason:grund,issuerListings:Number.isFinite(stock.issuerListings)?stock.issuerListings:null,
   metrics:gesperrt.slice()};
  return stock;
 }
 async function getUniverse(){try{const c=await hydrateFullUniverseFactors(await hydrateCapabilities(await init()));
  const members=Array.isArray(c.capabilities&&c.capabilities.members)?c.capabilities.members:[];
  const index=await universeIndex();
  const stocks=members.map(m=>{const s=broadRow(c,m);if(s&&!permission(c,s.ticker,'raw').allowed)s.price={value:null,unit:'USD',state:'UNAVAILABLE',reason:'DISPLAY_NOT_PERMITTED'};return s&&ohneErfundenenNamen(mitVerzeichnis(s,index.byTicker[s.ticker]));}).filter(Boolean);
  return {state:stocks.length?'AVAILABLE':'UNAVAILABLE',stocks,scope:'CANONICAL_PRODUCT_UNIVERSE',
   universeSize:stocks.length,factorReady:stocks.filter(s=>s.factorState==='AVAILABLE').length,
   productCapabilityState:c.productSummary?.schemaVersion==='1.0.0'?'AVAILABLE':'UNAVAILABLE',
   productUniverseSize:c.productSummary?.counts?.productUniverse||stocks.length,capabilityCounts:c.productSummary?.counts||{},
   totalMarketState:'CAPABILITY_PROJECTED',source:'/quant/data/universe/market-capability.json'};
 }catch{return unavailable('SOURCE_MISSING');}}
 async function getMarketIntelligence(){
  const universe=await getUniverse();
  return {version:'1.0.0',state:universe.state,scope:universe.scope,
   marketPulse:{state:'UNAVAILABLE',reason:'NO_APPROVED_FULL_MARKET_VIEW'},
   observations:universe.stocks.map(stock=>({stock,trend:stock.above200.state!=='AVAILABLE'||stock.above50.state!=='AVAILABLE'
    ?{state:'SOURCE_MISSING',label:'Trend derzeit nicht verfügbar'}
    :{state:'AVAILABLE',label:stock.above200.value>0&&stock.above50.value>0?'Über wichtigen Trendbereichen':'Trendbereiche prüfen',
      explanation:'Vergleich des letzten verfügbaren Kurses mit dem 50- und 200-Tage-Durchschnitt. Keine Prognose.',
      evidence:[{label:'Abstand zum 50-Tage-Durchschnitt',metric:stock.above50},{label:'Abstand zum 200-Tage-Durchschnitt',metric:stock.above200}]}}))};
 }
 async function getTechnicalIntelligence(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  try{const c=await init(),canonical=await identity(ticker);if(!canonical)return unavailable('INVALID_IDENTITY');
   const member=await memberFor(c,ticker);
   /* DAS ARTEFAKT ENTSCHEIDET, NICHT DIE VORMERKUNG.
    *
    * Hier stand `member.t!=='TECHNICAL_READY'` als Riegel VOR dem Lesen des
    * Bundles. Gemessen am 26.09.2026, nachdem die Materialisierung
    * denselben Riegel abgelegt hat: 26 Titel haben ein veroeffentlichtes
    * Bundle im Shard, und ihre Vormerkung steht auf INSUFFICIENT_HISTORY,
    * weil der Deckungsbericht vom 11.09. ist. Der Dienst verschwieg damit
    * 26 fertige Auswertungen - die Setup-Beobachtung zeigte sie (die liest
    * das Artefakt), die Aktienseite nicht. Dieselbe Ursache eine Schicht
    * weiter aussen.
    *
    * Die Vormerkung behaelt ihre Aufgabe: sie spricht, wenn es NICHTS
    * Veroeffentlichtes gibt (unten im catch, mit dem Grund je Titel). Sie
    * darf nur nicht ueberstimmen, was der Produzent geschrieben hat. */
   if(!member)return {...unavailable('TECHNICAL_EVIDENCE_NOT_PUBLISHED'),unavailability:null};
   const stock=await row(c,ticker)||broadRow(c,member);if(!stock)return unavailable('SOURCE_MISSING');
   function status(value,labels){return labels[value]?{state:'AVAILABLE',code:value,label:labels[value]}:{state:'SOURCE_MISSING',code:null,label:'Nicht verfügbar'};}
   try{if(!permission(c,ticker,'raw').allowed)throw Error('DISPLAY_NOT_PERMITTED');const source=await technicalSource(ticker,member.m),b=source.bundle;
    if(source.instrumentId!==ticker||source.isMock!==false||source.dataMode!=='real'||source.source!=='tiingo'||!b||b.instrumentId!==ticker||!validDate(b.dataCutoff)||b.dataCutoff>new Date().toISOString().slice(0,10)||!b.methodologyVersion) return unavailable('INVALID_TECHNICAL_PROVENANCE');
    return {state:'AVAILABLE',ticker,asOf:b.dataCutoff,methodology:b.methodologyVersion,evidenceLevel:'FULL_WORKSPACE',fullWorkspace:true,
     lag:await analysisLag(b.dataCutoff,await publishedPriceAsOf(member.m)),
     trend:status(b.trend?.direction,{BULLISH:'Aufwärtstrend',BEARISH:'Abwärtstrend',NEUTRAL:'Keine klare Richtung',SIDEWAYS:'Seitwärts'}),
     momentum:status(b.momentum?.state,{STRONG_POSITIVE:'Stark positiv',POSITIVE:'Positiv',NEUTRAL:'Neutral',NEGATIVE:'Negativ',STRONG_NEGATIVE:'Stark negativ'}),
     volatility:status(b.volatility?.regime,{NORMAL:'Normal',HIGH:'Erhöht',LOW:'Niedrig',EXTREME:'Sehr hoch'}),
     elliott:status(b.elliott?.status,{OK:'Validierte Zählung',LOW_CONFIDENCE:'Niedriger Method Fit',AMBIGUOUS:'Mehrere mögliche Zählungen',VALID:'Gültige Zählung',INSUFFICIENT_DATA:'Historie reicht nicht aus',NO_VALID_COUNT:'Keine gültige Zählung'}),
     elliottMethodology:b.elliottMethodologyVersion||null,isProbability:false,
     workspace:'/elliott/#/'+encodeURIComponent(ticker),elliottWorkspace:'/elliott/#/'+encodeURIComponent(ticker)+'?ansicht=profi'};
   }catch{
    /* Kein veroeffentlichtes Bundle - HIER entscheidet die Vormerkung wie
     * bisher, samt Grund je Titel. Ohne diese Zeile wuerde ein Titel, den
     * der Produzent ausdruecklich NICHT auswertet, ueber die reduzierte
     * Auskunft doch etwas zeigen; das waere die Ausweitung, die dieser Fix
     * gerade nicht ist. */
    if(member.t!=='TECHNICAL_READY')return {...unavailable('TECHNICAL_EVIDENCE_NOT_PUBLISHED'),unavailability:await technicalUnavailability(ticker)};
    const consumer=await consumerFor(ticker),metrics=consumer?.metrics||{};
    const momentum=Number.isFinite(metrics.return6M)?metrics.return6M:stock.momentum6m?.value,volatility=Number.isFinite(metrics.volatility252d)?metrics.volatility252d:stock.volatility?.value,distance=Number.isFinite(metrics.distanceTo52wHigh)?metrics.distanceTo52wHigh:stock.distanceTo52wHigh?.value;
    const unavailability=await technicalUnavailability(ticker);
    if(!Number.isFinite(momentum)||!Number.isFinite(volatility))return {...unavailable('TECHNICAL_EVIDENCE_NOT_PUBLISHED'),unavailability};
    return {state:'AVAILABLE',ticker,asOf:consumer?.asOf||stock.asOf,methodology:'market-factors-1.0.0',evidenceLevel:'REDUCED_EVIDENCE',fullWorkspace:false,unavailability,
     trend:{state:Number.isFinite(distance)?'AVAILABLE':'SOURCE_MISSING',code:null,label:Number.isFinite(distance)?(distance>=-0.1?'Nahe am 52-Wochen-Hoch':'Unter dem 52-Wochen-Hoch'):'Nicht verfügbar'},
     momentum:{state:'AVAILABLE',code:momentum>=0?'POSITIVE':'NEGATIVE',label:momentum>=0?'6M positiv':'6M negativ'},
     volatility:{state:'AVAILABLE',code:'MEASURED',label:(volatility*100).toLocaleString('de-DE',{maximumFractionDigits:1})+' %'},
     elliott:{state:'UNAVAILABLE',code:null,label:'Kein publiziertes Elliott-Bundle'},elliottMethodology:null,isProbability:false};
   }
  }catch{return unavailable('SOURCE_MISSING');}
 }
 async function getStockIntelligence(ticker){ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  /* Die Aktienseite laedt die Faktoren selbst. Vorher hatte sie sie nur, wenn
     vorher eine Liste geladen war: Direktaufruf ohne Volatilitaet und Drawdown,
     Stand der Marktkennzahlen veraltet (Audit 03.10.2026). */
  try{const c=await factorsFor(await init(),ticker),canonical=await identity(ticker);if(!canonical)return (await outsideEquityUniverse(ticker))||unavailable('INVALID_IDENTITY');
   const member=await memberFor(c,ticker);if(!member)return identityOnlyStock(ticker);
   const panelCandidate=c.panel?.securities?.[ticker];if(panelCandidate&&panelCandidate.securityId!=='sec_'+ticker)return unavailable('INVALID_IDENTITY');
   let stock=await row(c,ticker)||broadRow(c,member);if(!stock)return identityOnlyStock(ticker);
   const consumer=await consumerFor(ticker);if(consumer)stock=applyConsumer(stock,consumer);if(!permission(c,ticker,'raw').allowed)stock.price={value:null,unit:'USD',state:'UNAVAILABLE',reason:'DISPLAY_NOT_PERMITTED'};
   try{
    /* Fuer die Titel mit voller Historie (Konfiguration: fullHistory) liefert der Release
       neben der Tagesdatei (rund 1 MB) eine Kursansicht mit Datum, Schluss und
       Splitfaktor je Kerze (build-release.mjs, goldenChartView). Alles, was
       diese Funktion und die Seite je Kerze lesen, steht darin; ohne sie die volle Datei. */
    const fullHistory=c.preview?.discoverSeries?.fullHistory;let p=null;
    /* Prüfung 29.11.2026: Die volle Tagesdatei wird nur für fullHistory veröffentlicht (development-preview.json). Für alle
       anderen Titel war der Abruf ein sicherer 404 je Aufruf; sie gehen ohne Anfrage in den Rückfall (Kurshistorie, catch unten). */
    if(Array.isArray(fullHistory)&&!fullHistory.includes(ticker))throw Error('NO_FULL_HISTORY');
    if(Array.isArray(fullHistory)&&fullHistory.includes(ticker)&&/^[A-Za-z0-9_-]+$/.test(String(stock.masterMemberId||''))){
     try{const view=await load('/quant/data/market/golden-preview/daily/'+stock.masterMemberId+'.chart.json');if(view&&view.chartView==='golden-chart-view-1.0.0')p=view;}catch{/* keine Ansicht: volle Datei */}
    }
    if(!p)p=await load('/quant/data/market/golden-preview/daily/'+stock.masterMemberId+'.json');
    if(p.securityId!==stock.masterMemberId||p.provider!=='tiingo'||p.isMock===true||p.dataMode==='mock'||!p.publishBasis||!Array.isArray(p.bars))throw Error('identity');
    const bars=p.bars.filter(b=>validDate(b.date)&&b.date<=new Date().toISOString().slice(0,10));
    /* DER CHART TRAEGT DIE BASIS, DIE SEIN VERTRAG BINDET.
     *
     * Gemessen am 25.09.2026: dieser Pfad liefert die Rohkurse des
     * Anbieters, und der Chart zeichnete sie. Bei NVDA faellt der
     * 10:1-Split vom 10.06.2024 in die Fenster 3J, 5J, 10J und Max -
     * der Kurs steht am Vortag bei 1.208,88 und am Splittag bei 121,79,
     * also minus 89,9 Prozent an einem Tag, die es nie gab. Bei AAPL
     * dasselbe mit dem 4:1 vom 31.08.2020 in 10J und Max. Die Bildunter-
     * schrift sagte es im Kleingedruckten ("Splits koennen historische
     * Kursspruenge verursachen"); ein Anfaenger sieht den Absturz.
     *
     * Option C bindet das Modul `chart` auf SPLIT_ADJUSTED_PRICE. Die
     * Reihe wird deshalb hier rekonstruiert - mit derselben kanonischen
     * Rekonstruktion wie im Faktorlauf (RAW_CLOSE + SPLIT_FACTOR), nicht
     * mit der dividendenbereinigten Spalte des Anbieters und nicht mit
     * einer zweiten Rechnung.
     *
     * Fehlt ein Baustein, bleibt die Reihe roh UND sagt es: die Stufe
     * geht als 'unadjusted' hinaus, und die Oberflaeche schreibt es
     * hin. Was nicht passiert: eine als splitbereinigt ausgezeichnete
     * Reihe, die es nicht ist. */
    const bausteine=!!ReturnSeries&&bars.length>0&&bars.every(b=>Number.isFinite(b.close)&&b.close>0&&b.splitFactor!==null&&b.splitFactor!==undefined&&Number.isFinite(b.splitFactor)&&b.splitFactor>0);
    const splitbereinigt=bausteine?ReturnSeries.splitAdjustedColumn(bars,'close'):null;
    const chartBars=splitbereinigt?bars.map((b,i)=>({...b,close:splitbereinigt[i],rawClose:b.close})):bars;
    const splitEvents=bars.filter(b=>Number.isFinite(b.splitFactor)&&b.splitFactor!==1).length;
    stock.chart={state:chartBars.length?'AVAILABLE':'SOURCE_MISSING',bars:chartBars,
     adjustmentStatus:splitbereinigt?'splitAdjusted':'unadjusted',
     priceSource:splitbereinigt?'RECONSTRUCTED_FROM_SPLIT_FACTOR':'PROVIDER_RAW_CLOSE',
     providedAdjustmentStatus:p.adjustmentStatus,splitEvents};
   }catch{const history=await getHistoricalPriceHistory(ticker);stock.chart=history.state==='AVAILABLE'?history:{state:'UNAVAILABLE',bars:[],reason:history.reason||'HISTORY_NOT_PUBLISHED'};}
   /* DIE ANTWORT AUF "WAS KOSTET SIE?" STAND IM CHART DANEBEN.
    *
    * Gemessen am 26.09.2026 ueber die 500er-Stichprobe: 52 Titel bekamen
    * keinen letzten Kurs, und bei 33 von ihnen zeichnete die Seite
    * gleichzeitig eine vollstaendige Reihe - AHT-P-D etwa 270 Handelstage
    * bis zum 25.09., letzter Punkt 5,17. Die Kopfzahl sagte "nicht
    * verfuegbar" und der Chart darunter zeigte sie. Der Grund hiess
    * PRICE_LEVEL_WITHHELD, also "zurueckgehalten" - dabei hielt niemand
    * etwas zurueck: die Breitzeile fuehrt fuer Titel ausserhalb des Panels
    * einfach kein Kursniveau.
    *
    * Kein zweiter Leseweg und keine zweite Herkunftspruefung: genommen wird
    * der letzte Punkt DERSELBEN Reihe, die der Chart traegt - sie hat ihren
    * Vertrag schon bestanden, und ein Leser kann die Zahl mit den Augen
    * nachpruefen. Was nicht passiert: ein Kurs aus einer anderen Quelle,
    * ein aelterer Stand ohne Datum, oder ein Wert trotz fehlender Freigabe -
    * DISPLAY_NOT_PERMITTED bleibt unberuehrt. */
   if(!Number.isFinite(stock.price&&stock.price.value)&&(!stock.price||stock.price.reason!=='DISPLAY_NOT_PERMITTED')){
    const letzter=stock.chart&&stock.chart.state==='AVAILABLE'?(stock.chart.bars||[]).slice(-1)[0]:null;
    if(letzter&&validDate(letzter.date)&&letzter.date<=new Date().toISOString().slice(0,10)&&Number.isFinite(letzter.close)&&letzter.close>0){
     stock.price={value:letzter.close,unit:stock.chart.currency||'USD',state:'AVAILABLE',
      basis:'PUBLISHED_CLOSE_FROM_SERIES',asOf:letzter.date,
      adjustmentStatus:stock.chart.adjustmentStatus||null};
    }else{
     /* Auch ohne Reihe steht dort jetzt der gemessene Grund und nicht die
        Behauptung, jemand halte etwas zurueck. */
     stock.price={value:null,unit:'USD',state:'UNAVAILABLE',reason:'NO_PUBLISHED_PRICE_SERIES'};
    }
   }
   stock._factorValues=(factorRowOf(c,member.m)||{}).values||{};stock.quant=await getQuantWorkspace(ticker);stock.setupState=await setupFor(stock);stock.health=await marketHealth([stock]);
   /* Dasselbe Verzeichnis, das die Liste liest. Es traegt Name, letzten Kurs
      und die Zahl der Handelstage, auf denen der Faktorlauf gerechnet hat -
      die Aktienseite darf daran nicht weniger wissen als die Liste. */
   try{mitVerzeichnis(stock,await universeEntry(ticker));}catch{/* das Verzeichnis ist eine Ergaenzung, keine Bedingung */}
   ohneErfundenenNamen(stock);
   /* NACH dem Verzeichnis, weil erst es den Grund mitbringt - und nach der
      Arbeitsflaeche, weil auch ihre Kennzahlen daran haengen. */
   withholdValuation(stock);
   return stock;
   }catch{const known=await identityOnlyStock(ticker,'SOURCE_MISSING');return known.identityState==='AVAILABLE'?known:unavailable('SOURCE_MISSING');}}
 async function getSignals({lookback=20}={}){
  if(![5,20,60].includes(lookback))return {state:'UNAVAILABLE',events:[],results:[],reason:'INVALID_SIGNAL_WINDOW'};
  try{const c=await hydrateCapabilities(await init());
   try{const artifact=await compressedJSON('/quant/data/product/technical-signals-v1/signals-'+lookback+'.json.gz');
    if(artifact?.schemaVersion!=='market-signals-product-1.0.0'||artifact.lookback!==lookback||artifact.scope!=='CANONICAL_PRODUCT_UNIVERSE'||!Array.isArray(artifact.results)||!Array.isArray(artifact.events))throw Error('INVALID_SIGNAL_PRODUCT_ARTIFACT');
    const members=new Set((c.capabilities.members||[]).map(m=>m.s)),results=artifact.results.filter(r=>members.has(r.ticker)&&permission(c,r.ticker).allowed);
    if(results.length!==artifact.results.length||artifact.events.some(e=>!members.has(e.ticker)))throw Error('INVALID_SIGNAL_PRODUCT_SCOPE');
    const available=results.filter(r=>r.state==='AVAILABLE'),events=artifact.events.filter(e=>permission(c,e.ticker).allowed);
    return {state:available.length?'AVAILABLE':'UNAVAILABLE',partial:available.length!==results.length,results,events,coverage:artifact.counts||{requested:results.length,available:available.length,unavailable:results.length-available.length},scope:'CANONICAL_PRODUCT_UNIVERSE',materializedAt:artifact.generatedAt};
   }catch{}
   const calendar=await load('/quant/config/market-calendar.json'),results=await Promise.all((c.preview.scope||[]).map(async ticker=>{
   if(!permission(c,ticker,'raw').allowed||!permission(c,ticker).allowed)return {ticker,state:'UNAVAILABLE',reason:'DISPLAY_NOT_PERMITTED',events:[]};
   try{const stock=await row(c,ticker);if(!stock)return {ticker,state:'UNAVAILABLE',reason:'INVALID_IDENTITY',events:[]};return {ticker,...MarketSignals.build(await load('/quant/data/market/golden-preview/daily/'+stock.masterMemberId+'.json'),{ticker,recipes:getRecipes(),lookback,calendar})};}catch{return {ticker,state:'UNAVAILABLE',reason:'SOURCE_MISSING',events:[]};}
  }));const available=results.filter(r=>r.state==='AVAILABLE');return {state:available.length?'AVAILABLE':'UNAVAILABLE',partial:available.length!==results.length,results,events:available.flatMap(r=>r.events).sort((a,b)=>b.asOf.localeCompare(a.asOf)||a.ticker.localeCompare(b.ticker)),scope:'APPROVED_DISPLAY_SET'};
  }catch{return {state:'UNAVAILABLE',events:[],results:[],reason:'SOURCE_MISSING'};}
 }
 function radarModules(events,limit){
  const definitions=[
   ['momentum-entered','positive-momentum','ENTERED','Momentum wieder nicht negativ','Neue belegte Wechsel in eine nicht negative Sechs-Monats-Entwicklung.'],
   ['trend-entered','above-long-trend','ENTERED','Langfristigen Trendbereich zurückgewonnen','Neue belegte Wechsel an oder über den 200-Tage-Durchschnitt.'],
   ['momentum-exited','positive-momentum','EXITED','Momentum unter null gefallen','Neue belegte Wechsel in eine negative Sechs-Monats-Entwicklung.'],
   ['trend-exited','above-long-trend','EXITED','Langfristigen Trendbereich verlassen','Neue belegte Wechsel unter den 200-Tage-Durchschnitt.']
  ];
  return definitions.map(([id,definitionId,transition,title,description])=>{const seen=new Set(),items=[];for(const event of events){if(event.definitionId!==definitionId||event.transition!==transition||seen.has(event.ticker))continue;seen.add(event.ticker);items.push(event);if(items.length===limit)break;}return {id,title,description,definitionId,transition,items};});
 }
 async function getRadarIntelligence({lookback=20,limit=12}={}){
  if(![5,20,60].includes(lookback)||!Number.isInteger(limit)||limit<1||limit>50)return {state:'UNAVAILABLE',reason:'INVALID_RADAR_SELECTION',modules:[]};
  const signals=await getSignals({lookback});if(signals.state!=='AVAILABLE')return {state:'UNAVAILABLE',reason:signals.reason||'SIGNAL_EVIDENCE_NOT_PUBLISHED',modules:[],coverage:signals.coverage||null};
  return {state:'AVAILABLE',version:'1.0.0',scope:signals.scope,lookback,coverage:signals.coverage,materializedAt:signals.materializedAt||null,eventCount:signals.events.length,eventTickerCount:new Set(signals.events.map(e=>e.ticker)).size,modules:radarModules(signals.events,limit),quantScore:{state:'UNAVAILABLE',reason:'QUANT_V2_NOT_ACTIVE'},marketRegime:await getMarketRegime()};
 }
 async function getComparison(tickers){let selected;try{selected=CompareWorkspace.validate(tickers);}catch{return {state:'UNAVAILABLE',reason:'INVALID_COMPARISON',companies:[],families:[]};}return CompareWorkspace.build(selected,await Promise.all(selected.map(async ticker=>{const model=await getQuantWorkspace(ticker);return model.state==='AVAILABLE'?model:{...model,ticker};})));}
 async function getMarketDataHealth(ticker){if(ticker!==undefined)ticker=String(ticker||'').toUpperCase();const data=await getUniverse();return marketHealth(ticker===undefined?data.stocks:data.stocks.filter(s=>s.ticker===ticker));}
 async function marketHealth(stocks){try{const calendar=await load('/quant/config/market-calendar.json');return MarketHealth.build(stocks,calendar);}catch{return MarketHealth.build(stocks,null);}}
 async function getMarketSession({now}={}){try{const calendar=await load('/quant/config/market-calendar.json');return MarketSession.build(calendar,now===undefined?new Date().toISOString():now);}catch{return MarketSession.build(null,now);}}
 async function getHomeIntelligence(tickers=[]){const [watchlist,session]=await Promise.all([tickers.length?getWatchlistIntelligence(tickers):WatchlistWorkspace.build([],null),getMarketSession()]);let market={state:'UNAVAILABLE',scope:'FEATURED_FULL_INTELLIGENCE_SET',observations:[]};try{const c=await init(),stocks=(await Promise.all((c.preview.scope||[]).map(ticker=>row(c,ticker)))).filter(Boolean);market={state:stocks.length?'AVAILABLE':'UNAVAILABLE',scope:'FEATURED_FULL_INTELLIGENCE_SET',observations:stocks.map(stock=>({stock,trend:stock.above200.state!=='AVAILABLE'||stock.above50.state!=='AVAILABLE'?{state:'SOURCE_MISSING',label:'Trend derzeit nicht verfügbar'}:{state:'AVAILABLE',label:stock.above200.value>0&&stock.above50.value>0?'Über wichtigen Trendbereichen':'Trendbereiche prüfen',explanation:'Vergleich des letzten verfügbaren Kurses mit dem 50- und 200-Tage-Durchschnitt. Keine Prognose.',evidence:[{label:'Abstand zum 50-Tage-Durchschnitt',metric:stock.above50},{label:'Abstand zum 200-Tage-Durchschnitt',metric:stock.above200}]}}))};}catch{}return {version:'1.0.0',state:market.state,scope:market.scope,market,watchlist,session,health:await marketHealth(market.observations.map(o=>o.stock)),dataMode:'LATEST_AVAILABLE_EOD',isLive:false};}
 async function getWatchlistIntelligence(tickers){
  let selected;try{selected=WatchlistWorkspace.validate(tickers);}catch{return {state:'UNAVAILABLE',reason:'INVALID_WATCHLIST',members:[]};}
  if(!selected.length)return WatchlistWorkspace.build([],null);
  const [universe,signals,summary]=await Promise.all([getUniverse(),getSignals({lookback:60}),load('/quant/data/product/technical-signals-v1/summary.json').catch(()=>null)]);
  try{const c=await init(),signalIndex=new Map((signals.results||[]).map(result=>[result.ticker,result])),technical=await Promise.all(selected.map(ticker=>getTechnicalWorkspace(ticker))),capabilities={};
   selected.forEach((ticker,index)=>{const signal=signalIndex.get(ticker),workspace=technical[index],elliottAvailable=workspace?.state==='AVAILABLE'&&!['UNAVAILABLE','INSUFFICIENT_DATA'].includes(workspace.elliott?.status);capabilities[ticker]={
    signals:signal?{state:signal.state,reason:signal.reason||null,asOf:signal.asOf||null,from:signal.from||null,lookback:signal.lookback||60,events:Array.isArray(signal.events)?signal.events:[]}:{state:'UNAVAILABLE',reason:'SIGNAL_EVIDENCE_NOT_PUBLISHED',events:[]},
    technical:workspace?.state==='AVAILABLE'?{state:'AVAILABLE',asOf:workspace.asOf,methodology:workspace.methodology,workspace:'/elliott/#/'+encodeURIComponent(ticker)}:{state:'UNAVAILABLE',reason:workspace?.reason||'TECHNICAL_BUNDLE_NOT_PUBLISHED'},
    elliott:elliottAvailable?{state:'AVAILABLE',status:workspace.elliott.status,workspace:'/elliott/#/'+encodeURIComponent(ticker)+'?ansicht=profi'}:{state:'UNAVAILABLE',reason:workspace?.state==='AVAILABLE'?'ELLIOTT_COUNT_NOT_VALIDATED':workspace?.reason||'ELLIOTT_BUNDLE_NOT_PUBLISHED'}
   };});
   const coverage={selectable:universe.productUniverseSize||universe.stocks.length,signalsCapable:signals.coverage?.available||0,technicalCapable:summary?.counts?.technicalFullBundles||0,elliottCapable:summary?.counts?.elliottCapable||0};
   return WatchlistWorkspace.build(selected,{...universe,stocks:universe.stocks.map(stock=>permission(c,stock.ticker,'raw').allowed?stock:{...stock,price:{value:null,unit:'USD',state:'UNAVAILABLE',reason:'DISPLAY_NOT_PERMITTED'}})},{capabilities,coverage});
  }catch{return WatchlistWorkspace.build(selected,universe);}
 }
 async function getPortfolioIntelligence(positions){try{const universe=await getUniverse(),c=await init();return PortfolioWorkspace.build(positions,{...universe,stocks:universe.stocks.map(stock=>permission(c,stock.ticker,'raw').allowed?stock:{...stock,marketState:'UNAVAILABLE'})});}catch{return unavailable('INVALID_PORTFOLIO');}}
 async function getStrategyContext(){
  try{const [quant,backtest,quantV2,universe]=await Promise.all([load('/quant/methodology/quant-v1.json'),load('/quant/methodology/backtest-v1.json'),load('/quant/methodology/quant-v2.json'),getUniverse()]);
   /* EINE FASSUNG, EINE QUELLE.
    *
    * Hier stand die Zeichenkette 'quant-v2.1.0' ein zweites Mal. Beim
    * Sprung auf quant-v2.2.0 hat genau das die Strategieoberflaeche
    * geschlossen - fail-closed, also richtig gesperrt, aber aus dem
    * falschen Grund: nicht weil der Vertrag unbekannt war, sondern weil
    * eine Kopie der Versionsnummer nicht mitgezogen wurde. Das Tor bleibt
    * zu, wenn der Vertrag von dem abweicht, wogegen dieser Code geschrieben
    * ist - es fragt jetzt die Faktor-Engine, die diese Bindung ohnehin
    * fuehrt. */
   if(quantV2?.methodologyVersion!==FactorEvidence.DERIVED_FROM||quantV2.status!=='SPECIFIED_NOT_ACTIVE'||quantV2.publication?.allowed!==false)throw Error('INVALID_QUANT_V2_GATE');
   Methodology.configure({quant,backtest,quantV2});return {state:'AVAILABLE',definition:Strategy.defaults(),factors:Strategy.RANKABLE_FACTORS,weightings:Strategy.WEIGHTINGS,
    currentSelection:{state:universe.state,scope:universe.scope,selectable:universe.productUniverseSize||universe.stocks.length,filterEngine:'CANONICAL_QUERY_ENGINE',ranking:{state:'UNAVAILABLE',reason:'QUANT_V2_NOT_ACTIVE'}},
    quantV2:{methodologyVersion:quantV2.methodologyVersion,status:quantV2.status,publicationAllowed:false,factorOrder:quantV2.factorOrder.slice(),factorReadiness:Object.fromEntries(quantV2.factorOrder.map(id=>[id,quantV2.factors[id].readiness]))},
    rebalance:backtest.rebalance.allowed,timings:backtest.execution.allowedTimings,costs:backtest.costs,constraints:backtest.constraints,
    methodology:backtest.methodologyVersion,backtest:{state:'UNAVAILABLE',reason:'REAL_BACKTEST_GATE_NOT_VALIDATED',
     /* Gemessen statt behauptet. Ein Nutzer, dem nur 'nicht validiert'
      * gesagt wird, kann nicht einschätzen, ob das eine Formalie oder ein
      * echtes Hindernis ist - und die beiden mittleren Punkte sind echte
      * Hindernisse, die sich am 2026-09-23 genau beziffern ließen. */
     checks:[['Historische Fundamentaldaten','Die veröffentlichten Faktorwerte beschreiben den heutigen Stand. Für einen Backtest müsste zu jedem vergangenen Stichtag bekannt sein, was damals schon veröffentlicht war — sonst fließt Wissen aus der Zukunft in eine Aussage über die Vergangenheit.'],['Historisches Universum','Von jedem Index liegt genau eine Mitgliedschafts-Momentaufnahme vor (15.09.2026). Ein Backtest darauf würde die heutigen Mitglieder auf die gesamte Vergangenheit anwenden und alle seither ausgeschiedenen Titel weglassen — das Ergebnis sähe dadurch systematisch besser aus, als es war.'],['Kapitalmaßnahmen','Die veröffentlichten Kursreihen sind splitbereinigt und tragen keine Ausschüttungen. Bei Dividendentiteln fehlt damit ein wesentlicher Teil des Ergebnisses. Eine dividendenbereinigte Grundlage ist beim Datenanbieter nachgewiesen vorhanden; sie umzustellen ändert jede veröffentlichte Momentum- und Rückgangszahl und ist deshalb eine eigene, versionierte Entscheidung.'],['Vergleichsindex','Veröffentlicht sind Kursreihen einzelner Aktien, keine Indexstände. Ohne eine Vergleichsreihe auf demselben Kalender und derselben Kursbasis lässt sich nicht sagen, ob ein Ergebnis besser war als der Markt oder nur so gut.'],['Ausführung & Reproduktion','Die Kostenannahmen sind definiert, aber ein geprüfter historischer Lauf liegt nicht vor. Erst er zeigt, ob dieselben Regeln zweimal dasselbe Ergebnis liefern.']]}};
  }catch{return unavailable('STRATEGY_METHODOLOGY_MISSING');}
 }
 async function getQuantWorkspace(ticker){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  /* Der Bewertungsgrund gilt fuer BEIDE Wege dieser Funktion - den Panelweg
     und den breiten. Er wird deshalb einmal davor geholt und am Ende auf das
     Ergebnis angewandt, statt zweimal formuliert zu werden. */
  let grund=null,verzeichnisName=null,zurueckgehalten=false;
  try{const eintrag=await universeEntry(ticker);grund=eintrag&&eintrag.v?eintrag.v:null;verzeichnisName=eintrag&&eintrag.n?eintrag.n:null;zurueckgehalten=nameZurueckgehalten(eintrag);}catch{}
  /* DER NAME GILT AUCH HIER.
     Gemessen am 28.09.2026 ueber eine Probe von 977 Titeln: 976 trugen auf
     dieser Flaeche das KUERZEL als Firmennamen ("A" statt "Agilent
     Technologies, Inc."), einer den Panelnamen in Versalien. Der breite Weg
     laeuft nicht durch mitVerzeichnis, und der Panelweg liest die Panelzeile
     - beide Namen sind nicht die Identitaetsquelle. */
  const mitGrund=(model)=>{if(model&&model.state==='AVAILABLE'&&grund)withholdValuation({marketCapReason:grund,quant:model});
   if(model&&model.state==='AVAILABLE'&&verzeichnisName)model.name=verzeichnisName;
   else if(model&&model.state==='AVAILABLE'&&zurueckgehalten){model.name=null;model.nameReason=NAME_ZURUECKGEHALTEN;}
   return ohneErfundenenNamen(model);};
  try{const c=await init();const stock=await row(c,ticker);if(stock)return mitGrund(QuantWorkspace.build(stock,{...c.panel.securities[ticker],securityId:stock.securityId},c.panel.versions));
   const member=await memberFor(c,ticker);if(!member)return unavailable('INVALID_IDENTITY');let broad=broadRow(c,member);if(!broad)return unavailable('SOURCE_MISSING');const consumer=await consumerFor(ticker);if(consumer)broad=applyConsumer(broad,consumer);broad._factorValues=(c.factorIndex&&c.factorIndex[member.m]||{}).values||{};const model=broadQuantWorkspace(broad);if(!permission(c,ticker).allowed)for(const family of model.families.filter(f=>['value','momentum','risk'].includes(f.id)))for(const item of family.metrics){item.value=null;item.state='UNAVAILABLE';item.reason='DISPLAY_NOT_PERMITTED';}return mitGrund(model);
  }catch{return unavailable('SOURCE_MISSING');}
 }
 async function getTechnicalWorkspace(ticker){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  try{const c=await init();const member=await memberFor(c,ticker);if(!member||member.t!=='TECHNICAL_READY')return unavailable('TECHNICAL_BUNDLE_NOT_PUBLISHED');
   if(!permission(c,ticker,'raw').allowed)return unavailable('DISPLAY_NOT_PERMITTED');
   const instrument=await identity(ticker);if(!instrument)return unavailable('INVALID_IDENTITY');
   const source=await technicalSource(ticker,member.m);
   if(source.source!=='tiingo')return unavailable('UNSUPPORTED_MARKET_SOURCE');
   return TechnicalWorkspace.build(source,{ticker});
  }catch{return unavailable('SOURCE_MISSING');}
 }
 async function getHistoricalFundamentals(ticker,selection={}){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  try{const instrument=await identity(ticker);if(!instrument)return unavailable('INVALID_IDENTITY');
   const c=await init(),member=await memberFor(c,ticker);if(!member||member.fr!==true)return unavailable('FUNDAMENTALS_NOT_PUBLISHED');
   if(selection.period==='quarterly'){
    if(!/^\d{10}$/.test(instrument.cik))return unavailable('FUNDAMENTAL_IDENTITY_UNAVAILABLE');
     const shard=instrument.cik.slice(-2),bucket=await compressedJSON('/quant/data/sec/quarterly/'+shard+'.json.gz');
     if(bucket?.schema!=='vu-quant-quarterly-shard-1.0.0'||bucket.shard!==shard)return unavailable('INVALID_QUARTERLY_SHARD');
     const projected=bucket.issuers?.[instrument.cik];if(!projected)return unavailable('SOURCE_MISSING');
     return History.buildQuarterly(projected,{...identityModel(instrument),cik:instrument.cik,metric:selection.metric,period:'quarterly'});
   }
   const consumer=await consumerFor(ticker);if(consumer){const projected=History.buildConsumer(consumer,{...identityModel(instrument),cik:instrument.cik,metric:selection.metric,period:selection.period});if(projected.state==='AVAILABLE'||projected.reason!=='PERIOD_NOT_IN_CONSUMER_ARTIFACT')return projected;}
   const index=await load('/quant/data/sec/inspector_index.json'),entry=index.companies?.find(s=>s.ticker===ticker);if(!entry?.cik||entry.cik!==instrument.cik)return unavailable('SOURCE_MISSING');
   return History.build(await load('/quant/data/sec/inspector/'+ticker+'.json'),{ticker,cik:instrument.cik,metric:selection.metric,period:selection.period});
  }catch{return unavailable('SOURCE_MISSING');}
 }
 // Artifact paths are resolved from canonical identity, never a free-form URL.
 async function publicPermission(ticker,dataClass='marketData',form='raw'){
  const c=await config();return policy.check({providerId:'tiingo',dataClass,audience:'public',form,ticker,gates:c.gates}).allowed;
 }
 async function getHistoricalPriceHistory(ticker,selection={}){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  if(selection.columns&&selection.columns!=='close')return unavailable('OHLCV_NOT_IN_SERIES_ARTIFACT');
  if((selection.from&&!validDate(selection.from))||(selection.to&&!validDate(selection.to))||(selection.from&&selection.to&&selection.from>selection.to))return unavailable('INVALID_SELECTION');
  try{const instrument=await identity(ticker);if(!instrument)return unavailable('INVALID_IDENTITY');
   if(!/^[A-Za-z0-9_-]+$/.test(instrument.masterMemberId))return unavailable('INVALID_IDENTITY');
   const long=selection.range==='MAX'||selection.grain==='weekly';
   const path='/quant/data/market/discover-series'+(long?'-long':'')+'/'+instrument.masterMemberId+'.json';
   const source=await load(path),today=new Date().toISOString().slice(0,10);
   if(source.schemaVersion!==(long?'discover-series-long-1.0.0':'discover-series-1.1.0')||source.securityId!==instrument.masterMemberId||source.ticker!==ticker||source.dataMode!=='real'||source.source!=='tiingo'||source.provider!=='tiingo'||source.status!=='CALCULATED'||source.priceSeriesType!=='SPLIT_ADJUSTED'||source.grain!==(long?'weekly':'daily')||!source.publishBasis||!validDate(source.asOf)||source.asOf>today||!source.currency||!Array.isArray(source.points))return unavailable('INVALID_HISTORY_CONTRACT');
   let previous='';
   for(const point of source.points){if(!Array.isArray(point)||point.length!==2||!validDate(point[0])||point[0]<=previous||point[0]>source.asOf||!Number.isFinite(point[1])||point[1]<=0)return unavailable('INVALID_HISTORY_POINTS');previous=point[0];}
   const bars=source.points.filter(([date])=>(!selection.from||date>=selection.from)&&(!selection.to||date<=selection.to)).map(([date,close])=>({date,close}));
   return {state:bars.length?'AVAILABLE':'INSUFFICIENT_HISTORY',identity:identityModel(instrument),bars,grain:source.grain,currency:source.currency,asOf:source.asOf,adjustmentStatus:source.priceSeriesType,sourcePath:path,availableFrom:source.from,availableTo:source.to,columns:['close'],pitEligibility:'NOT_CERTIFIED',fullDailyHistory:false};
  }catch{return unavailable('SOURCE_MISSING');}
 }
 async function getIntraday(ticker){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return unavailable('INVALID_IDENTITY');
  try{const instrument=await identity(ticker);if(!instrument)return unavailable('INVALID_IDENTITY');
   const index=await load('/quant/data/market/intraday/index.json');
   if(index.schemaVersion!=='intraday-index-1.1.0')return unavailable('INVALID_INTRADAY_INDEX');
   const today=new Date().toISOString().slice(0,10);
   const session=Object.keys(index.available||{}).filter(date=>validDate(date)&&date<=today&&Array.isArray(index.available[date])&&index.available[date].includes(ticker)).sort().at(-1);
   if(!session)return {state:'INTRADAY_UNAVAILABLE',identity:identityModel(instrument),reason:'NO_PUBLISHED_SNAPSHOT'};
   if(!/^[A-Za-z0-9_-]+$/.test(instrument.masterMemberId))return unavailable('INVALID_IDENTITY');
   const path='/quant/data/market/intraday/'+session+'/'+instrument.masterMemberId+'.json',snapshot=await load(path);
   if(snapshot.securityId!==instrument.masterMemberId||snapshot.symbol!==ticker||snapshot.sessionDate!==session||snapshot.publishable!==true||!IntradaySnapshot?.validate(snapshot).ok||!Number.isFinite(Date.parse(snapshot.asOf))||Date.parse(snapshot.asOf)>Date.now())return unavailable('INVALID_INTRADAY_CONTRACT');
   return {state:'INTRADAY_AVAILABLE',identity:identityModel(instrument),snapshot,points:snapshot.points,asOf:snapshot.asOf,sessionDate:session,isLive:false,isDelayed:snapshot.isDelayed,priceSemantics:'UNSPECIFIED',sourcePath:path};
  }catch{return unavailable('SOURCE_MISSING');}
 }
 /* Die Freigabe des Live-Stroms steht in quant/api/realtime-capability.js (eine Stelle fuer Quant und Technical);
    hier nur die Verdrahtung mit der eigenen Identitaet, Konfiguration und Freigabe-Politik. */
 let realtimeCapability=null;
 function getRealtimeCapability(ticker){
  if(!realtimeCapability)realtimeCapability=RealtimeCapability.create({loadJSON:load,displayPolicy:policy,master:Master,directory:Directory,identity,config,publicPermission});
  return realtimeCapability.getRealtimeCapability(ticker);
 }
 function getRecipes(){return [
  {id:'positive-momentum',title:'Kursstärke entdecken',explanation:'Unternehmen mit nicht negativer Kursentwicklung über sechs Monate.',field:'momentum6m',threshold:0,rule:'Kursentwicklung über 6 Monate ≥ 0 %'},
  {id:'growing-business',title:'Wachsendes Geschäft',explanation:'Unternehmen, deren ausgewiesenes Umsatzwachstum mindestens 20 Prozent beträgt.',field:'revenueGrowth',threshold:20,rule:'Umsatzwachstum ≥ 20 %'},
  {id:'above-long-trend',title:'Über dem langfristigen Trend',explanation:'Unternehmen, deren Kurs auf oder über dem 200-Tage-Durchschnitt liegt.',field:'priceTo200dma',threshold:0,rule:'Abstand zum 200-Tage-Durchschnitt ≥ 0 %'}
 ].map(recipe=>{const query=queryEngine.createQuery({filters:[{field:recipe.field,operator:'gte',value:recipe.threshold,scale:'raw'}],sort:[{field:recipe.field,direction:'desc'}],limit:50});const predicate=Rules.fromQuery(query);return {...recipe,version:'1.0.0',query,predicate,predicateHash:Rules.predicateHash(predicate)};});}
 async function getDiscover(){const collections=await Promise.all(getRecipes().map(async recipe=>({...recipe,result:await screen(recipe.query)})));return {collections,scope:'APPROVED_DISPLAY_SET'};}
 /* Eine Abfrage gehoert genau einer Methodik. Welche Zeilen sie sieht,
  * entscheidet deshalb die Methodik und nicht der Aufrufer: Quant V2 liest
  * die Faktorevidenz-Tabelle, alles andere das bestehende Produktuniversum.
  * Gemischte Abfragen kommen hier nicht an - der Screener-Vertrag weist sie
  * schon beim Bauen ab. */
 async function screenFactorEvidence(query){
  const [screening,universe]=await Promise.all([getFactorEvidenceScreening(),getUniverse()]);
  if(screening.state!=='AVAILABLE')return unavailable(screening.reason||'EVIDENCE_UNAVAILABLE');
  if(universe.state!=='AVAILABLE')return universe;
  /* Der Handelsstatus gehoert dem Company Master, nicht dieser Tabelle.
   * Die Evidenzzeile erbt ihn deshalb aus dem kanonischen Universum, und
   * ein Titel ohne kanonische Bestaetigung erscheint gar nicht - die
   * Query Engine wuerde ihn sonst still als inaktiv herausfiltern. */
  const byTicker=new Map((universe.stocks||[]).map(stock=>[stock.ticker,stock]));
  const rows=screening.rows.filter(row=>byTicker.has(row.ticker)).map(row=>({...row,status:'active'}));
  const result=queryEngine.execute(query,rows);
  return {state:'AVAILABLE',query:result.query,queryHash:result.queryHash,
   scope:'CANONICAL_PRODUCT_UNIVERSE',methodologyVersion:screening.methodologyVersion,
   namespace:screening.namespace,asOf:screening.asOf,publication:screening.publication,
   eligible:rows.length,
   stocks:result.rows.map(row=>({...(byTicker.get(row.ticker)||{ticker:row.ticker,name:row.ticker}),evidence:row}))};
 }
 async function screen(query){try{
  const routed=typeof g.VUScreenerWorkspace!=='undefined'||typeof module!=='undefined'
   ? (options.screenerWorkspace||(typeof module!=='undefined'&&module.exports?require('./screener-workspace.js'):g.VUScreenerWorkspace))
   : null;
  const chosen=routed&&typeof routed.methodologyOf==='function'?routed.methodologyOf(query):null;
  if(chosen&&chosen.source==='FACTOR_EVIDENCE_SCREENING')return await screenFactorEvidence(query);
  const c=await init();const universe=await getUniverse();if(universe.state!=='AVAILABLE')return universe;
  if(!queryEngine.validate(query).valid)return unavailable('INVALID_SCREEN_RULES');
  const usesPrice=query.filters.some(f=>f.field==='price')||query.sort.some(s=>s.field==='price');
  if(usesPrice&&universe.stocks.some(s=>!permission(c,s.ticker,'raw').allowed))return unavailable('PRICE_DISPLAY_NOT_PERMITTED');
  const rows=universe.stocks.map(s=>({
   ticker:s.ticker,securityId:s.securityId,status:'active',
   price:s.price.value,
   momentum6m:s.momentum6m.value,momentum12m:s.momentum12m.value,
   priceTo200dma:s.priceTo200dma.value,priceTo50dma:s.priceTo50dma.value,
   distanceTo52wHigh:s.distanceTo52wHigh.value,volatility:s.volatility.value,drawdown:s.drawdown.value,
   revenueGrowth:s.revenueGrowth.value,operatingMargin:s.operatingMargin.value,
   fcfMargin:s.fcfMargin.value,roic:s.roic.value,
   capabilities:s.capabilities,factorState:s.factorState
  }));
  const result=queryEngine.execute(query,rows);
  return {state:'AVAILABLE',query:result.query,queryHash:result.queryHash,scope:universe.scope,
   eligible:rows.length,stocks:result.rows.map(r=>universe.stocks.find(s=>s.ticker===r.ticker))};
 }catch{return unavailable('SOURCE_OR_QUERY_UNAVAILABLE');}}
 /* DIE EINE AUSKUNFT, AUS DEN VORHANDENEN MODULEN.
  *
  * Bis M40 beantwortete die Reise elf Fragen an elf Stellen - und keine
  * davon zusammen. Hier werden die Antworten, die die Dienste ohnehin
  * liefern, EINMAL geholt und der Auskunfts-Engine uebergeben. Kein zweiter
  * Leseweg, keine zweite Schwelle, keine neue Quelle: was diese Funktion
  * zurueckgibt, steht Wort fuer Wort auf den Werten, die die Module schon
  * veroeffentlichen.
  *
  * Die Flaechen rufen sie, statt sich die Saetze selbst zu bilden - sonst
  * haetten Aktienseite und Quant-Ansicht zwei Zusammenfassungen desselben
  * Titels, und ein Leser zwei Wahrheiten. */
 /* Fuer die Aktienseite (Art und Gattungszahl im Kopf): der Eintrag oder null, nie ein Fehler. */
 async function universeEntryOrNull(ticker){
  ticker=String(ticker||'').toUpperCase();if(!/^[A-Z0-9.-]{1,12}$/.test(ticker))return null;
  try{return (await universeEntry(ticker))||null;}catch{return null;}
 }
 /* Concurrent head/brief consumers share work only while it is pending.
    No settled value or permission decision survives the request. */
 const pendingStocks=new Map();
 function sharedStockIntelligence(ticker){
  const key=String(ticker||'').toUpperCase();
  if(pendingStocks.has(key))return pendingStocks.get(key);
  const pending=getStockIntelligence(key).finally(()=>{if(pendingStocks.get(key)===pending)pendingStocks.delete(key);});
  pendingStocks.set(key,pending);return pending;
 }
 async function getIntelligenceBrief(ticker){
  ticker=String(ticker||'').toUpperCase();
  if(!IntelligenceBrief||!/^[A-Z0-9.-]{1,12}$/.test(ticker))return {state:'UNAVAILABLE',reason:'INVALID_IDENTITY'};
  const factorEvidence=getFactorEvidence(ticker).catch(()=>({state:'UNAVAILABLE',reason:'SOURCE_MISSING'}));
  const [stock,factors,setup,patterns,match,technical]=await Promise.all([
   sharedStockIntelligence(ticker).catch(()=>null),
   factorEvidence,
   getSetupObservation(ticker).catch(()=>({state:'UNAVAILABLE',reason:'SOURCE_MISSING'})),
   getPatternMatch(ticker).catch(()=>({state:'UNAVAILABLE',reason:'SOURCE_MISSING'})),
   getStrategyMatch(ticker,factorEvidence).catch(()=>({state:'UNAVAILABLE',reason:'SOURCE_MISSING'})),
   getTechnicalIntelligence(ticker).catch(()=>({state:'UNAVAILABLE',reason:'SOURCE_MISSING'}))]);
  return {state:'AVAILABLE',ticker,...IntelligenceBrief.build({stock,factors,setup,patterns,match,technical}),
   sources:{stock,factors,setup,patterns,match,technical}};
 }
 return {getRealBacktest,searchInstruments,getUniverseEntry:universeEntryOrNull,getIntelligenceBrief,getMarketDataHealth,getComparison,getHomeIntelligence,getMarketSession,getWatchlistIntelligence,getSignals,getRadarIntelligence,getPortfolioIntelligence,getStrategyContext,getQuantWorkspace,getTechnicalWorkspace,getHistoricalFundamentals,getHistoricalPriceHistory,getIntraday,getRealtimeCapability,getUniverse,getMarketIntelligence,getTechnicalIntelligence,getStockIntelligence:sharedStockIntelligence,getFactorEvidence,getFactorEvidenceScreening,getProfileRanking,getQuantRanking,getSetupObservation,getSetupScreenIndex,getStrategyIndex,getMarketRegime,getPatternMatch,getStrategyProfiles,getStrategyMatch,getHistoricalCases,getAssignmentChange,getQuantRadar,getQuantRadarHome,getRadarDayCounts,getRadarCards,getSetupLifecycle,getRadarCard,getSignalTracking,getBacktest,getEvidenceStatus,getRecipes,getDiscover,screen,workspaces};
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else g.VUProductServices=api;
})(typeof window!=='undefined'?window:globalThis);
