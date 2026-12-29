/* Canonical Discover admission independent of analysis gates. */
(function(root,factory){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const Contract=node?require('./contract.js'):root.VUDiscover.Contract;
  /* Aktienseite in der Form der US-Aktiendatei (europe-detail.js); im Browser erst beim Aufruf gesucht (Ladereihenfolge). */
  const detailEngine=node?()=>require('./europe-detail.js'):()=>root.VUDiscover&&root.VUDiscover.EuropeDetail||null;
  const api=factory(Contract,detailEngine);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.VUDiscover=root.VUDiscover||{};root.VUDiscover.EuropeProduct=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Contract,detailEngine){
  'use strict';
  const VERSION='discover-europe-product-2.3.0';
  const QUANT_MISSING='Quant-Analyse für dieses Wertpapier noch nicht verfügbar.';
  const TECHNICAL_MISSING='Technische Analyse für dieses Wertpapier noch nicht verfügbar.';
  /* Freigabe je Aktie (core/europe-publication-isolation.js): eine nicht freigegebene Aktie wird mit Grundklasse gekennzeichnet, nie mit Kurs. */
  const WITHHELD='Für diese Aktie liegen derzeit keine geprüften aktuellen Kurse vor.';
  const REASONS={PROVIDER_DATA_UNAVAILABLE:'Grund: Die Datenquelle liefert für diese Aktie derzeit keine Kurse.',
    PRICE_DISCONTINUITY_UNRESOLVED:'Grund: Ungeklärter Kurssprung. Kurse erscheinen erst nach geprüfter Klärung.',
    PRICES_NOT_CURRENT:'Grund: Der letzte geprüfte Schlusskurs ist nicht mehr aktuell.',
    ADMISSION_CHECK_FAILED:'Grund: Die Kursdaten haben eine Qualitätsprüfung nicht bestanden.',
    DELISTED:'Grund: Die Aktie wird nach einem Delisting nicht mehr an der Börse gehandelt.'};
  const copy=value=>JSON.parse(JSON.stringify(value));
  const unavailable=reason=>({state:'UNAVAILABLE',reason,source:'VU_CANONICAL_EUROPE',asOf:null,data:null,publicationAllowed:false});
  /* Europa-Phase 2 (Owner 21.12.2026): Ziel jeder Europa-Aktie ist die Aktienseite /aktie/#/<securityId> (aktie/europa.js, wie US /aktie/#/<T>);
     die Discover-Seite #/s/EUROPE/<securityId> bleibt für Lesezeichen erreichbar. */
  const href=id=>'/aktie/#/'+encodeURIComponent(id);
  const discoverBasis=r=>r.discoverPriceBasis||r.priceBasis;
  /* FISCAL_ADJUSTED_CLOSE: ganze Reihe aus der zweiten Quelle (Fiscal.ai), dort um Dividenden und Kapitalmaßnahmen bereinigt, nur Schlusskurs. */
  const basisLabel=basis=>basis==='CANONICAL_SPLIT_ADJUSTED'?'split-bereinigt · kanonisch geprüft':basis==='FISCAL_ADJUSTED_CLOSE'?'bereinigt (Dividenden und Kapitalmaßnahmen) aus einer zweiten Quelle':'unbereinigt';
  /* Europa in Euro (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen. Dollar würde ich nur bei us Aktien
     verwenden“). Die Daten bleiben in der Börsenwährung (CHF, DKK, SEK, GBX …); umgerechnet wird erst hier, für die Anzeige, über den
     zentralen FX-Layer (opts.fx.series -> VUFx.Bootstrap.regionSeries: EZB-Referenzkurs je Tag, GBX -> GBP über die Registry).
     Eine Euro-Aktie geht unverändert durch. Gelingt die Umrechnung nicht vollständig, bleibt die Aktie in ihrer Börsenwährung. */
  const convertedLabel=from=>'umgerechnet aus '+(from==='GBX'?'GBX (Pence)':from)+' · EZB-Referenzkurs je Tag';
  function create(options){
    const opts=options||{},client=opts.client,watch=opts.watchlist;
    const audience=opts.audience||'public',privatePreview=audience==='research'&&opts.privateResearch===true;
    const cutoff=opts.now?String(opts.now).slice(0,10):null;
    if(cutoff&&!Number.isFinite(Date.parse(opts.now)))throw Error('VALID_EVALUATION_TIME_REQUIRED');
    if(!['public','research'].includes(audience)||(audience==='research'&&!privatePreview))throw Error('EXPLICIT_PRIVATE_RESEARCH_PREVIEW_REQUIRED');
    if(!client||['getSecurity','getReadiness','getPriceSeries','getLatestPrice','search'].some(name=>typeof client[name]!=='function'))throw Error('EUROPE_CORE_CONTRACT_REQUIRED');
    if(!watch||['add','save','reload','remove','values'].some(name=>typeof watch[name]!=='function'))throw Error('EUROPE_CANONICAL_WATCHLIST_REQUIRED');
    if(!Array.isArray(opts.securityRefs))throw Error('EUROPE_CANONICAL_REFERENCES_REQUIRED');
    const refs=new Map(),cache=new Map(),blocked=new Map(),indexes=opts.indexes&&typeof opts.indexes==='object'?opts.indexes:{};
    const fx=opts.fx&&typeof opts.fx.series==='function'?opts.fx:null,views=new Map();
    /** Reihe {points, segments} in Euro; null = unverändert (Euro-Aktie, kein FX-Layer, Umrechnung unvollständig). */
    async function inEuro(series,currency){
      if(!fx||!currency||currency==='EUR'||!series||!Array.isArray(series.points)||!series.points.length)return null;
      const last=series.points[series.points.length-1],key=currency+'\n'+series.points.length+'\n'+series.points[0][0]+'\n'+last[0]+'\n'+last[1];
      if(!views.has(key))views.set(key,Promise.resolve().then(()=>fx.series(series.points,currency)).then(r=>{
        if(!r||r.available!==true||!Array.isArray(r.points)||r.points.length!==series.points.length||r.points.some((p,n)=>!p||p[0]!==series.points[n][0]||!(p[1]>0)))return null;
        const at=new Map(r.points.map(p=>[p[0],p[1]]));
        return {points:r.points.map(p=>[p[0],p[1]]),segments:Array.isArray(series.segments)?series.segments.map(seg=>seg.map(p=>[p[0],at.get(p[0])])):undefined,
          currency:r.displayCurrency,originalCurrency:r.quoteUnit||currency,fx:{method:r.fxMethod,lastRate:r.lastRate||null,source:'EZB-Referenzkurse'}};
      }).catch(()=>null).then(v=>{if(!v)views.delete(key);return v;}));
      return views.get(key);
    }
    async function view(data){return inEuro({points:data.chart.data.points,segments:data.chart.data.segments},data.identity.currency);}
    (Array.isArray(opts.blocked)?opts.blocked:[]).forEach(b=>{if(b&&typeof b.securityId==='string'&&REASONS[b.reasonClass])blocked.set(b.securityId,b.reasonClass);});
    opts.securityRefs.forEach(value=>{
      const id=typeof value==='string'?value:value&&value.securityId;
      if(typeof id!=='string'||!id||refs.has(id)||(typeof value==='object'&&value.region&&value.region!=='EUROPE'))throw Error('INVALID_EUROPE_CANONICAL_REFERENCE');
      refs.set(id,{region:'EUROPE',securityId:id});
    });
    const available=(data,asOf)=>({state:'AVAILABLE',reason:null,source:'VU_CANONICAL_EUROPE',asOf:asOf||null,data,audience,privatePreview,publicationAllowed:!privatePreview});
    async function permission(id){
      const ref=refs.get(id);if(!ref)return {error:unavailable('CANONICAL_ID_NOT_ACCEPTED')};
      const result=await client.getReadiness(ref),r=result.data;
      if(result.state!=='AVAILABLE'||!r)return {error:unavailable('DISPLAY_RIGHTS_OR_PRODUCT_GATE_CLOSED')};
      if(!privatePreview&&(!Number.isInteger(r.publicTier)||r.publicTier<2))return {error:unavailable('DISPLAY_RIGHTS_OR_PRODUCT_GATE_CLOSED')};
      if(r.UNIVERSE_IDENTITY_READY!==true||r.DISCOVER_ELIGIBLE!==true||!['CHART_READY','CHART_LIMITED'].includes(r.CHART))
        return {error:unavailable('DISCOVER_ADMISSION_REQUIRED')};
      return {ref,readiness:r};
    }
    /** Kennzeichnung ohne Kurs: Identität, Grundklasse und Hinweistext. */
    async function withheld(id){
      if(!refs.has(id))return null;
      let identity=null;try{const r=await client.getSecurity(refs.get(id));if(r.state==='AVAILABLE'&&r.data&&r.data.securityId===id)identity=r.data;}catch(_){}
      if(!identity)return null;
      let reasonClass=blocked.get(id);
      if(!reasonClass){let codes=[];try{const r=await client.getReadiness(refs.get(id));codes=r.data&&r.data.discoverReasonCodes||[];}catch(_){}
        reasonClass=codes.length&&codes.every(c=>c==='LAST_CLOSE_TOO_OLD_OR_UNVERIFIABLE')?'PRICES_NOT_CURRENT':'ADMISSION_CHECK_FAILED';}
      return {securityId:id,name:identity.name||identity.ticker,ticker:identity.ticker,mic:identity.mic||null,href:href(id),reasonClass,message:WITHHELD,reason:REASONS[reasonClass]};
    }
    async function anyAdmitted(){for(const id of refs.keys()){if(!blocked.has(id)&&!(await permission(id)).error)return true;}return false;}
    function meaningful(result,i,r){
      const d=result.data,points=d&&d.points;
      if(result.state!=='AVAILABLE'||!d||d.securityId!==i.securityId||d.listingId!==i.listingId||d.currency!==i.currency||d.basis!==discoverBasis(r)||(d.quoteUnit&&d.quoteUnit!==i.currency)||
        !['RAW_UNADJUSTED','CANONICAL_SPLIT_ADJUSTED','FISCAL_ADJUSTED_CLOSE'].includes(d.basis)||!Array.isArray(points)||points.length<20)return false;
      for(let n=0;n<points.length;n++){
        const p=points[n];
        if(!Array.isArray(p)||!/^\d{4}-\d{2}-\d{2}$/.test(p[0])||!Number.isFinite(Date.parse(p[0]))||new Date(p[0]).toISOString().slice(0,10)!==p[0]||
          p[0]>(cutoff||new Date().toISOString().slice(0,10))||typeof p[1]!=='number'||!Number.isFinite(p[1])||p[1]<=0||(n>0&&points[n-1][0]>=p[0]))return false;
      }
      if(d.segments!==undefined){
        if(!Array.isArray(d.segments)||!d.segments.length)return false;
        const flat=d.segments.flat();
        if(d.segments.some(segment=>!Array.isArray(segment)||!segment.length)||flat.length!==points.length||
          flat.some((point,n)=>!Array.isArray(point)||point[0]!==points[n][0]||point[1]!==points[n][1]))return false;
      }
      return d.from===points[0][0]&&d.to===points[points.length-1][0]&&Date.parse(d.to)-Date.parse(d.from)>=30*86400000;
    }
    async function admitted(id){
      const p=await permission(id);if(p.error)return p.error;
      const key=id+'\n'+discoverBasis(p.readiness);
      if(!cache.has(key))cache.set(key,(async()=>{
        const identity=await client.getSecurity(p.ref),i=identity.data;
        if(identity.state!=='AVAILABLE'||i.securityId!==id||i.region!=='EUROPE')return unavailable('EUROPE_IDENTITY_CONTRACT_MISMATCH');
        const chart=await client.getPriceSeries(p.ref,{range:'1Y',basis:discoverBasis(p.readiness)});
        if(!meaningful(chart,i,p.readiness))return unavailable('MEANINGFUL_CANONICAL_CHART_REQUIRED');
        const price=await client.getLatestPrice(p.ref),d=price.data;
        if(price.state!=='AVAILABLE'||d.securityId!==id||d.listingId!==i.listingId||d.currency!==i.currency||(d.quoteUnit&&d.quoteUnit!==i.currency)||d.basis!==chart.data.basis||
          d.date!==chart.data.to||d.close!==chart.data.points[chart.data.points.length-1][1])return unavailable('CANONICAL_LATEST_PRICE_MISMATCH');
        let logo=null;
        if(typeof client.getLogo==='function'){const l=await client.getLogo(p.ref);if(l.state==='AVAILABLE'&&l.data.status==='LOGO_VALID')logo=l.data.key||null;}
        return available({identity:i,chart,price:d,logoKey:logo});
      })().catch(()=>unavailable('CANONICAL_DISCOVER_INPUT_UNAVAILABLE')));
      const result=await cache.get(key);
      if(result.state!=='AVAILABLE'){cache.delete(key);return result;}
      const [identity,price]=await Promise.all([client.getSecurity(p.ref),client.getLatestPrice(p.ref)]);
      const current=await permission(id);
      if(current.error)return current.error;
      const i=identity.data,d=price.data,old=result.data;
      if(identity.state!=='AVAILABLE'||!i||i.region!=='EUROPE'||price.state!=='AVAILABLE'||!d||
        ['securityId','listingId','companyId','currency','isin','mic'].some(field=>i[field]!==old.identity[field])||
        d.securityId!==id||d.listingId!==i.listingId||d.currency!==i.currency||(d.quoteUnit&&d.quoteUnit!==i.currency)||d.basis!==discoverBasis(current.readiness)||
        d.date!==old.price.date||d.close!==old.price.close||!meaningful(old.chart,i,current.readiness)){
        cache.delete(key);return unavailable('DISCOVER_ADMISSION_CHANGED');
      }
      return available({...copy(old),readiness:current.readiness});
    }
    function projection(data,eur){
      const i=data.identity,r=data.readiness,native=data.price;
      let price=native,points=data.chart.data.points,segments=data.chart.data.segments||[data.chart.data.points],currency=i.currency;
      if(eur){
        const n=eur.points.length,prev=n>1?eur.points[n-2][1]:null;
        price=Object.assign({},native,{close:eur.points[n-1][1],previousClose:prev,currency:eur.currency,
          changePercent:native.changePercent===null||prev===null?native.changePercent:Math.round((eur.points[n-1][1]/prev-1)*1e6)/1e4});
        points=eur.points;segments=eur.segments||[eur.points];currency=eur.currency;
      }
      const stock=Contract.normalizeStock({symbol:i.ticker,securityId:i.securityId,instrumentId:i.instrumentId,companyName:i.name,
        universeId:'EUROPE',dataMode:'real',currency,exchange:i.exchange||i.mic,price:price.close,changePercent:price.changePercent});
      return Object.assign(stock,{region:'EUROPE',companyId:i.companyId,listingId:i.listingId,country:i.country,isin:i.isin,
        europeRef:refs.get(i.securityId),href:href(i.securityId),logoKey:data.logoKey,universeLabel:'Europäische Aktien',
        scores:{leadership:null,momentum:null,relativeStrength:null,breakout:null},ranks:{},
        cardFundamentals:i.cardFundamentals||{status:'MISSING',metrics:[],marketCap:null},homeCardQuality:i.homeCardQuality||{},fundamentals:{available:false,message:'Für dieses Wertpapier liegen noch keine vollständig geprüften und zugeordneten Fundamentaldaten vor.'},
        technicalIntelligence:{layers:{}},quantAvailable:false,technicalAvailable:false,quantMessage:QUANT_MISSING,technicalMessage:TECHNICAL_MISSING,
        why:[],indexMemberships:[],readiness:r,discoveryEligible:true,asOf:price.date,priceBasis:price.basis,basisLabel:(data.chart.data.splitAdjusted?'split-bereinigt':basisLabel(price.basis))+(eur?' · '+convertedLabel(eur.originalCurrency):''),
        ...(eur?{originalCurrency:eur.originalCurrency,fxConversion:copy(eur.fx),nativeClose:{date:native.date,value:native.close,currency:i.currency}}:{}),
        priceSeries:Object.assign({status:'CALCULATED',source:'vu-core-europe',priceSeriesType:price.basis,range:'1Y',asOf:price.date},eur?{currency}:{},{points:copy(points),segments:copy(segments)}),
        chartStatus:r.CHART,freshness:r.discoverFreshness||price.freshness,sessionLag:r.sessionLag??null,provenance:price.provenance,privatePreview,
        series:{source:'vu-core-europe',ref:refs.get(i.securityId),priceSeriesType:price.basis},
        disclaimer:privatePreview?'Private Recherche-Vorschau · nicht öffentlich freigegeben.':'Informationen zur eigenen Recherche. Keine Anlageempfehlung.'});
    }
    async function search(query){
      if(!(await anyAdmitted()))return unavailable('DISPLAY_RIGHTS_OR_PRODUCT_GATE_CLOSED');
      const result=await client.search(query,{limit:100});if(result.state!=='AVAILABLE')return result;
      const entries=[],seen=new Set();
      for(const hit of result.data.results||[]){
        if(seen.has(hit.securityId))continue;seen.add(hit.securityId);
        const found=await admitted(hit.securityId);if(found.state!=='AVAILABLE')continue;
        const i=found.data.identity;
        entries.push({s:i.securityId,n:i.name,displaySymbol:i.ticker,m:true,a:i.mic,sec:null,r:null,d:null,h:false,w:null,
          region:'EUROPE',href:href(i.securityId),logoKey:found.data.logoKey});
      }
      const q=String(query||'').trim().toUpperCase();entries.sort((a,b)=>Number(b.displaySymbol===q)-Number(a.displaySymbol===q));
      return available({universeId:'EUROPE',universeLabel:'Europäische Aktien',entries:entries.slice(0,14)});
    }
    async function detail(id){
      const found=await admitted(id);
      if(found.state==='AVAILABLE'){
        /* Kennzahlen, Klartext und Indizes wie auf der US-Seite (nur die Aktienseite; Karten und Listen bleiben unverändert). */
        const eur=await view(found.data),base=projection(found.data,eur),E=detailEngine();
        let data=base;
        const bench=typeof opts.benchmark==='function'?await opts.benchmark().then(b=>b&&b.benchmark==='DAX'&&Array.isArray(b.points)?b.points:null,()=>null):null;
        if(E&&typeof E.enrich==='function'){try{data=E.enrich(base,{points:eur?eur.points:found.data.chart.data.points,benchmark:bench,provenance:found.data.chart.data.provenance||null,indexes:Array.isArray(indexes[id])?indexes[id]:[]});}catch(_){data=base;}}
        return available(data,found.data.price.date);
      }
      const notice=await anyAdmitted()?await withheld(id):null;return notice?Object.assign(found,{reason:blocked.has(id)?'PUBLICATION_BLOCKED':found.reason,withheld:notice}):found;
    }
    async function series(ref,seriesOptions){
      if(!ref||ref.region!=='EUROPE'||ref.listingId)return unavailable('PRIMARY_EUROPE_CANONICAL_REFERENCE_REQUIRED');
      const found=await admitted(ref.securityId);if(found.state!=='AVAILABLE')return found;
      const range=seriesOptions&&seriesOptions.range||'1Y';
      /* Wie die Aktienseite: in Euro, mit dem Kurs je Tag; die Börsenwährung steht in originalCurrency. */
      /* Eröffnung/Hoch/Tief (europe-ohlc-1) stehen nur in der 1-Jahres-Reihe; längere Zeiträume tragen sie für 1T mit. In Euro mit
         demselben Tageskurs wie der Schluss desselben Tages (Verhältnis Euro-Schluss zu Börsen-Schluss); ohne Kurs entfällt die Zeile. */
      const year=found.data.chart.data;
      const euro=async(d,asOf)=>{const eur=await inEuro({points:d.points,segments:d.segments},found.data.identity.currency),out=copy(d);
        if(!out.ohlc&&year&&year.ohlc)out.ohlc=copy(year.ohlc);
        if(eur){const orig=new Map(d.points.map(p=>[p[0],p[1]])),conv=new Map(eur.points.map(p=>[p[0],p[1]]));
          out.points=eur.points;if(eur.segments)out.segments=eur.segments;out.currency=eur.currency;out.quoteUnit=eur.currency;out.originalCurrency=eur.originalCurrency;out.fxConversion=copy(eur.fx);
          if(out.ohlc&&Array.isArray(out.ohlc.rows)){const rows=out.ohlc.rows.filter(r=>orig.get(r[0])>0&&conv.get(r[0])>0).map(r=>{const k=conv.get(r[0])/orig.get(r[0]);return [r[0],r[1]*k,r[2]*k,r[3]*k];});out.ohlc=rows.length?Object.assign(out.ohlc,{rows}):null;}}
        else if(out.ohlc&&Array.isArray(out.ohlc.rows)){const have=new Set(out.points.map(p=>p[0]));const rows=out.ohlc.rows.filter(r=>have.has(r[0]));out.ohlc=rows.length?Object.assign(out.ohlc,{rows}):null;}
        return available(out,asOf);};
      if(range==='1Y')return euro(found.data.chart.data,found.data.chart.asOf);
      const result=await client.getPriceSeries(refs.get(ref.securityId),{range,basis:discoverBasis(found.data.readiness)});
      const current=await permission(ref.securityId);if(current.error)return current.error;
      return meaningful(result,found.data.identity,current.readiness)?euro(result.data,result.asOf):unavailable('MEANINGFUL_CANONICAL_CHART_REQUIRED');
    }
    async function browse(page){
      const offset=page&&page.offset!==undefined?page.offset:0,limit=page&&page.limit!==undefined?page.limit:refs.size;
      if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>5000)throw Error('INVALID_EUROPE_PAGE');
      /* Optionale Auswahl (z. B. Deutschland): nur bekannte IDs, in der Reihenfolge der Referenzen. */const pick=page&&Array.isArray(page.ids)?new Set(page.ids):null,pool=Array.from(refs.keys()).filter(id=>!pick||pick.has(id)),ids=pool.slice(offset,offset+limit),rows=new Array(ids.length);let next=0;
      const held=new Array(ids.length);
      await Promise.all(Array.from({length:Math.min(6,ids.length)},async()=>{while(next<ids.length){const n=next++;const found=blocked.has(ids[n])?null:await admitted(ids[n]);if(found&&found.state==='AVAILABLE')rows[n]=projection(found.data,await view(found.data));else held[n]=ids[n];}}));
      const cards=rows.filter(Boolean);
      // Global "nicht verfügbar" nur, solange keine einzige Aktie freigegeben ist; sonst Kennzeichnung je Aktie.
      if(!cards.length&&!(await anyAdmitted()))return unavailable('DISPLAY_RIGHTS_OR_DISCOVER_GATE_CLOSED');
      const unavailableEntries=(await Promise.all(held.filter(Boolean).map(withheld))).filter(Boolean);
      if(!cards.length&&!unavailableEntries.length)return unavailable('DISPLAY_RIGHTS_OR_DISCOVER_GATE_CLOSED');
      return available({universeId:'EUROPE',universeLabel:'Europäische Aktien',cards,unavailable:unavailableEntries,nextOffset:offset+limit<pool.length?offset+limit:null,total:pool.length,title:'Europäische Aktien',
        rule:privatePreview?'Private Recherche-Vorschau · nicht öffentlich freigegeben.':'Europäische Unternehmen und ihre Kursverläufe. Tagesschlusskurse · unbereinigt.'});
    }
    async function toggle(id){
      watch.reload();const existing=watch.values().includes(id);
      if(existing)watch.remove(id);
      else{const found=await admitted(id);if(found.state!=='AVAILABLE')return found;watch.add(id);}
      watch.save();return available({securityId:id,saved:!existing});
    }
    function savedIds(){return watch.reload();}
    function remove(id){watch.reload();watch.remove(id);watch.save();return savedIds();}
    async function saved(){
      const members=[];
      for(const id of savedIds()){
        const found=await admitted(id),i=found.data&&found.data.identity;
        const notice=found.state==='AVAILABLE'?null:await withheld(id);
        members.push(found.state==='AVAILABLE'?{securityId:id,name:i.name,ticker:i.ticker,href:href(id),state:'AVAILABLE'}:
          notice?{securityId:id,name:notice.name,ticker:notice.ticker,href:notice.href,state:'UNAVAILABLE',reason:'DISCOVER_OR_DISPLAY_UNAVAILABLE',reasonClass:notice.reasonClass,message:notice.message,reasonText:notice.reason}:
          {securityId:id,name:null,ticker:null,href:null,state:'UNAVAILABLE',reason:'DISCOVER_OR_DISPLAY_UNAVAILABLE'});
      }
      return available({members});
    }
    /** Weitere Aktien aus dem ersten Index der Aktie (Katalogreihenfolge, ohne gesperrte); nur Kennungen, keine Bewertung. */
    function sameIndex(id,limit){
      const own=Array.isArray(indexes[id])?indexes[id]:[],first=own[0]&&own[0].index;if(!first)return {index:null,ids:[]};
      const ids=Array.from(refs.keys()).filter(x=>x!==id&&!blocked.has(x)&&(indexes[x]||[]).some(i=>i&&i.index===first));
      return {index:first,ids:ids.slice(0,Number.isInteger(limit)&&limit>0?limit:8)};
    }
    return {VERSION,universeId:'EUROPE',audience,privatePreview,search,detail,series,browse,toggle,saved,savedIds,remove,sameIndex};
  }
  return {VERSION,create,href,basisLabel,QUANT_MISSING,TECHNICAL_MISSING,WITHHELD,REASONS};
});
