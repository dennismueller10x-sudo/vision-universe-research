/* Public Europe reads only producer-owned canonical display artifacts. */
(function(root,factory){
  'use strict';

  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {
    root.VUDiscover.EuropeBootstrap=api;
    // Europa-Verzeichnis (Registry, Manifest 52 KB gz, Kalender, Rechtenachweis) erst, wenn jemand es braucht:
    // Suche, Alle-Aktien-Liste, Watchlist oder eine Europa-Route. Die Startseite wartet nicht darauf.
    if(/#\/(?:s|c|u|watchlist)\/EUROPE(?:\/|$)/.test(root.location.hash))api.ensure();
  }
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const BASE='/discover/data/europe/',scripts=new Map();
  function localURL(value){
    if(typeof value!=='string'||!(value.startsWith(BASE)||value==='/core/rights/marketstack-display.json')||value.includes('\\')||/%2f|%5c|%2e/i.test(value))throw Error('EUROPE_LOCAL_ARTIFACT_REQUIRED');
    const url=new URL(value,'https://vu.invalid');
    if(url.origin!=='https://vu.invalid'||!(url.pathname.startsWith(BASE)||url.pathname==='/core/rights/marketstack-display.json')||url.search||url.hash)throw Error('EUROPE_LOCAL_ARTIFACT_REQUIRED');
    return url.pathname;
  }
  /* Gleiche Wiederholung wie QuantShell.loadJSON (quant/ui/shell.js): 5xx, Netzfehler, 408 und 429 bis zu dreimal (400 ms, 800 ms),
     andere 4xx sofort. Hier als Antwort statt JSON, weil die Hash-Pruefung die Rohbytes braucht (Messung 20.11.2026: einzelne 503 neben Auslieferungen). */
  async function fetchRetry(url,init){
    for(let rest=3,delay=400;;rest--,delay*=2){
      let response=null;
      try{response=await root.fetch(url,init);}catch(error){if(rest<=1)throw error;}
      if(response&&(response.ok||!(response.status>=500||response.status===408||response.status===429)||rest<=1))return response;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  }
  async function sha(bytes){return Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');}
  async function read(binding){
    if(!binding||!/^\w{64}$/.test(binding.sha256)||!/^[a-f0-9]{64}$/.test(binding.sha256))throw Error('EUROPE_ARTIFACT_HASH_REQUIRED');
    const response=await fetchRetry(localURL(binding.url),{cache:'no-cache',credentials:'same-origin'});
    if(!response.ok)throw Error('EUROPE_ARTIFACT_UNAVAILABLE');
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength>30000000||await sha(bytes)!==binding.sha256)throw Error('EUROPE_ARTIFACT_HASH_MISMATCH');
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function loadScript(path){
    if(path==='/core/identity.js'&&root.VUCore&&root.VUCore.Identity||path==='/core/client.js'&&root.VUCore&&root.VUCore.Client)return Promise.resolve();
    /* Release-Waechter (quant/ui/release-guard.js): ein Tab von vor einem Deployment laedt keinen neuen Core-Code neben sein altes Discover;
       die Kennung gilt als Stempel. Ohne Waechter oder Kennung unveraendert. */
    const guard=root.VUReleaseGuard&&root.VUReleaseGuard.known&&root.VUReleaseGuard.known()?root.VUReleaseGuard:null;
    if(!scripts.has(path))scripts.set(path,new Promise((resolve,reject)=>{const insert=()=>{const script=root.document.createElement('script');script.src=path+(guard?'?v='+guard.identity().id:'');script.onload=resolve;script.onerror=()=>reject(Error('EUROPE_CORE_UNAVAILABLE'));root.document.head.append(script);};
      if(!guard)return insert();guard.beforeLoad().then(insert,()=>reject(Error('EUROPE_CORE_UNAVAILABLE')));}).catch(error=>{scripts.delete(path);throw error;}));
    return scripts.get(path);
  }
  function validRights(rights){return !!rights&&rights.display===true&&rights.commercial===true&&typeof rights.evidenceRef==='string'&&rights.evidenceRef.length>0&&Array.isArray(rights.dataPaths)&&rights.dataPaths.includes('IDENTITY')&&rights.dataPaths.includes('RAW_EOD')&&rights.dataPaths.every(v=>['IDENTITY','RAW_EOD'].includes(v));}
  function boundRights(registry,rights){
    return validRights(rights)&&registry&&registry.schema==='vu-marketstack-display-rights-1'&&registry.status==='CONFIRMED_BY_OWNER'&&registry.source==='OWNER_ATTESTATION'&&registry.permittedUse==='NORMALIZED_PRODUCT_DISPLAY'&&registry.rawRedistribution===false&&registry.evidenceRef===rights.evidenceRef&&registry.display===rights.display&&registry.commercial===rights.commercial&&Array.isArray(registry.dataPaths)&&JSON.stringify(registry.dataPaths.slice().sort())===JSON.stringify(rights.dataPaths.slice().sort());
  }
  function validateCatalog(manifest,catalog){
    if(!catalog||!Array.isArray(catalog.securities)||!catalog.securities.length||catalog.securities.some(s=>s.region!=='EUROPE'||typeof s.securityId!=='string'))throw Error('EUROPE_DISPLAY_CATALOG_REQUIRED');
    const ids=catalog.securities.map(s=>s.securityId),published=Object.keys(manifest.series);
    if(manifest.securityCount!==ids.length||new Set(ids).size!==ids.length||published.length!==ids.length||ids.some(id=>!manifest.series[id]))throw Error('EUROPE_PUBLISHED_SERIES_CATALOG_MISMATCH');
    // Freigabe je Aktie: die Sperrliste des Manifests muss genau den Katalog-Flags entsprechen.
    const p=manifest.publication;
    if(p!==undefined){
      const listed=new Map((p&&Array.isArray(p.blocked)?p.blocked:[]).map(b=>[b.securityId,b]));
      if(!p||p.universe!==ids.length||p.blockedCount!==listed.size||p.admitted+p.blockedCount!==ids.length||catalog.securities.some(s=>{const f=s.listings&&s.listings[0]&&s.listings[0].discoverPublication,b=listed.get(s.securityId);return b?!f||f.status!=='BLOCKED'||f.reasonClass!==b.reasonClass:!f||f.status!=='ADMITTED';}))throw Error('EUROPE_PUBLICATION_BLOCKED_LIST_MISMATCH');
    }
    return ids;
  }
  function create(manifest){
    if(!manifest||manifest.publicationAllowed!==true||!validRights(manifest.rights)||!manifest.catalog||!manifest.series||!manifest.calendar||!manifest.rightsEvidence||manifest.rightsEvidence.url!=='/core/rights/marketstack-display.json')throw Error('EUROPE_PUBLIC_RIGHTS_REQUIRED');
    let ready;
    async function connect(){
      if(!ready)ready=(async()=>{
        const rightsEvidence=await read(manifest.rightsEvidence);
        if(!boundRights(rightsEvidence,manifest.rights))throw Error('EUROPE_RIGHTS_REGISTRY_MISMATCH');
        let catalog=await read(manifest.catalog);
        validateCatalog(manifest,catalog);
        await loadScript('/core/identity.js');await loadScript('/core/client.js');
        await loadScript('/core/europe-discover-eligibility.js');await loadScript('/core/europe-session-proof.js');await loadScript('/quant/engines/return-series.js');await loadScript('/core/europe-price-adjustment.js');await loadScript('/core/europe-market-data.js');
        const calendar=await read(manifest.calendar);catalog=root.VUCore.EuropeSessionProof.refreshCatalog(catalog,calendar,{now:new Date().toISOString()});
        const Core=root.VUCore.EuropeMarketData,cache=new Map(),logoCache=new Map();
        const usClient=root.VUDiscover.usMarketDataClient||root.VUCore.Client.create({load:path=>root.QuantShell.loadJSON(path),universeId:'US_REAL'});
        const client=Core.create({catalog,rights:manifest.rights,audience:'public',usClient,logoResolver:async key=>{
          const asset=manifest.logos&&manifest.logos[key];if(!asset||typeof asset.path!=='string'||!/^\/discover\/logos\/[A-Za-z0-9_./-]+$/.test(asset.path)||asset.path.includes('..')||!/^[a-f0-9]{64}$/.test(asset.sha256))return null;
          if(!logoCache.has(key))logoCache.set(key,(async()=>{const response=await fetchRetry(asset.path);if(!response.ok)throw Error('EUROPE_LOGO_UNAVAILABLE');const bytes=await response.arrayBuffer();if(await sha(bytes)!==asset.sha256||bytes.byteLength!==asset.bytes)throw Error('EUROPE_LOGO_HASH_MISMATCH');return asset;})().catch(()=>null));return logoCache.get(key);
        },loadSeries:async request=>{
          const binding=request.range==='1Y'?manifest.series[request.securityId]:manifest.history&&manifest.history[request.securityId]&&manifest.history[request.securityId][request.range];
          if(!binding||!['RAW_UNADJUSTED','FISCAL_ADJUSTED_CLOSE'].includes(request.basis))throw Error('EUROPE_SERIES_NOT_PUBLISHED');
          const key=binding.sha256;
          if(!cache.has(key))cache.set(key,read(binding).catch(error=>{cache.delete(key);throw error;}));
          return cache.get(key);
        }});
        /* Europa in Euro (Owner 20.12.2026): Umrechnung für die Anzeige nur über den zentralen FX-Layer (quant/engines/fx/bootstrap.js). */
        const fxBoot=root.VUFx&&root.VUFx.Bootstrap&&typeof root.VUFx.Bootstrap.regionSeries==='function'?root.VUFx.Bootstrap:null;
        /* DAX-Vergleich (scripts/marketstack/europe-benchmark.mjs): erst beim ersten Aufruf einer Aktienseite geladen, Hash wie jede Europa-Datei. */
        let benchmarkCache=null;const product=root.VUDiscover.App.configureEurope({client,benchmark:manifest.benchmark?()=>benchmarkCache||(benchmarkCache=read(manifest.benchmark).catch(()=>null)):null,fx:fxBoot?{series:(points,quote)=>fxBoot.regionSeries(points,quote,'EUROPE')}:null,watchlist:Core.createWatchlist({catalog,storage:root.localStorage}),securityRefs:(()=>{/* Reihenfolge der Europa-Liste: Leitindizes zuerst (DAX; EURO STOXX 50 und nationale Leitindizes), dann MDAX, TecDAX, SDAX, dann Katalogreihenfolge. Nur Sortierung, keine Auswahl. */const rank={'DAX':0,'EURO STOXX 50':1,'CAC 40':1,'AEX':1,'SMI':1,'FTSEMIB':1,'FTSE 100':1,'IBEX 35':1,'BEL 20':1,'ATX':1,'OMXS30':1,'OMXC25':1,'OMXH25':1,'OBX':1,'PSI':1,'ISEQ 20':1,'MDAX':2,'TecDAX':3,'SDAX':4};return catalog.securities.map((s,i)=>({id:s.securityId,i,r:Math.min(9,...(s.indexes||[]).map(x=>x.index in rank?rank[x.index]:9))})).sort((a,b)=>a.r-b.r||a.i-b.i).map(x=>x.id);})(),blocked:manifest.publication&&manifest.publication.blocked||[],indexes:Object.fromEntries(catalog.securities.map(s=>[s.securityId,(s.indexes||[]).map(x=>({index:x.index,asOf:x.asOf||null}))])),audience:'public'});
        root.VUDiscover.publicEuropeManifest=manifest;return product;
      })().catch(error=>{ready=null;throw error;});
      return ready;
    }
    return {connect,async authority(){const [registry,calendar]=await Promise.all([read(manifest.rightsEvidence),read(manifest.calendar)]);return {allowed:boundRights(registry,manifest.rights),catalogSha256:manifest.catalog.sha256,calendar};}};
  }
  async function start(){
    const registryResponse=await fetchRetry('/core/registry/domains.json',{cache:'no-cache',credentials:'same-origin'});
    if(!registryResponse.ok)return null;
    const registry=await registryResponse.json();
    if(!Array.isArray(registry.domains)||!registry.domains.some(domain=>domain&&domain.id==='europeDiscoverDisplay'&&domain.artifact===BASE+'manifest.json'&&domain.producer==='scripts/marketstack/europe-discover-publication.mjs'))return null;
    const response=await fetchRetry(BASE+'manifest.json',{cache:'no-cache',credentials:'same-origin'});
    if(!response.ok)return null;
    const manifest=await response.json(),loader=create(manifest);
    root.VUDiscover.europePublicLoader=loader;
    root.document.dispatchEvent(new Event('vu-europe-available'));
    if(/#\/(?:s|c|u|watchlist)\/EUROPE(?:\/|$)/.test(root.location.hash))await loader.connect();
    return loader;
  }
  // Ein gemeinsamer Start fuer alle Nutzer, solange er gelingt; Fehler und ein leeres Ergebnis (HTTP-Fehler, nicht registriert) werden nicht festgehalten (naechster Aufruf versucht es erneut).
  let started=null;
  function ensure(){
    if(!started)started=start().then(loader=>{if(!loader)started=null;return loader;},()=>{started=null;return null;});
    return started;
  }
  return {start,ensure,create,read,localURL,validRights,boundRights,validateCatalog};
});
