/* Optional Europe screens use the existing Discover components and styles. */
(function (global) {
  'use strict';
  const D=global.VUDiscover, el=global.QuantShell.el;
  function navigationAllowed(){return false;}
  // Das Europa-Verzeichnis wird erst bei Bedarf geholt (Hash-Wechsel, eingefuegter Link, Verlauf): hier anstossen und abwarten.
  async function ensureLoader(){
    if(D.europePublicLoader)return;
    for(let i=0;i<320&&!D.EuropeBootstrap;i++)await new Promise(r=>setTimeout(r,25));
    if(D.EuropeBootstrap&&D.EuropeBootstrap.ensure){try{await D.EuropeBootstrap.ensure();}catch(_){}}
  }
  function attachApp({ctx,route,isReady}) {
    D.App={configureEurope(options){
      if(!D.EuropeProduct)throw Error('EUROPE_PRODUCT_MODULE_REQUIRED');
      D.europeProduct=D.EuropeProduct.create(options);
      if(isReady()&&ctx.universeId==='EUROPE')route();
      return D.europeProduct;
    },async selectUniverse(universeId){
      if(universeId==='EUROPE'&&!D.europeProduct){await ensureLoader();if(D.europePublicLoader)await D.europePublicLoader.connect();}
      if(!['US_REAL','EUROPE'].includes(universeId)||(universeId==='EUROPE'&&!D.europeProduct))throw Error('UNIVERSE_NOT_CONFIGURED');
      ctx.universeId=universeId;global.location.hash=universeId==='EUROPE'?'#/c/EUROPE/all':'#/';return route();
    },route};
  }
  function bindRoute(parts,ctx) {
    /* Owner 21.12.2026: eine europäische Aktie ist eine Aktie wie jede andere. Die alte Discover-Seite #/s/EUROPE/<id> leitet
       auf die Aktienseite /aktie/#/<id> um (dort wird die Adresse zum Kürzel, z. B. VOW.DE); Lesezeichen bleiben gültig. */
    if(parts[0]==='s'&&parts[1]==='EUROPE'&&parts[2]&&global.location&&global.location.replace){global.location.replace('/aktie/#/'+encodeURIComponent(decodeURIComponent(parts[2])));return true;}
    ctx.universeId = ['s','c','u','watchlist'].includes(parts[0]) && parts[1] === 'EUROPE' ? 'EUROPE' : 'US_REAL';
    return false;
  }
  function handles(parts,ctx) { return ctx.universeId==='EUROPE'&&['s','c','u','watchlist'].includes(parts[0]); }
  function loadIndex(ctx) { return ctx.universeId==='EUROPE'?null:D.LiveHub.loadIndex().catch(()=>null); }
  /* Merken: lokale Europa-Liste (securityId); angemeldet zugleich die Konto-Watchlist über die instrumentId des Katalogs
     (assets/watchlist-button.js#followListing, Owner 20.12.2026: Europa wie US-Aktien in Watchlist und Mein Dashboard). */
  function watchButton(root,id,product,symbol,instrumentId) {
    const button=el('button',{type:'button',class:'v2-watch-button'}),W=global.VUWatchButton,listing={instrumentId,ticker:symbol};
    const saved=()=>product.savedIds().includes(id)||!!(W&&W.inAccount&&W.inAccount(instrumentId));
    const paint=()=>{
      const on=saved();
      button.textContent=on?'♥ Auf Watchlist':'♡ Zur Watchlist';
      button.setAttribute('aria-pressed',String(on));
      button.setAttribute('aria-label',(on?'Auf Watchlist · ':'')+symbol+(on?' aus Watchlist entfernen':' zur Watchlist hinzufügen'));
    };
    button.onclick=async()=>{
      const want=!saved();
      if(product.savedIds().includes(id)!==want&&(await product.toggle(id)).state!=='AVAILABLE')return;
      paint();
      if(W&&W.followListing)W.followListing(listing,want).then(()=>{if(button.isConnected)paint();});
    };
    paint();root.prepend(button);
    const repaint=()=>{if(button.isConnected)paint();else for(const e of['vu-watchlist-ready','vu-watchlist-change'])global.removeEventListener(e,repaint);};
    for(const e of['vu-watchlist-ready','vu-watchlist-change'])global.addEventListener(e,repaint);
  }
  /** Gekennzeichnete Aktie ohne geprüfte aktuelle Kurse: Name, Grundklasse, kein Kurs und kein Chart. */
  function withheldRow(w){
    return el('div',{class:'v2-watch-row','data-withheld':w.reasonClass,'data-security-id':w.securityId},[
      el('a',{href:w.href,text:w.name+(w.ticker?' · '+w.ticker:'')}),el('span',{text:w.message+' '+w.reason})]);
  }
  /* M5 (08.11.2026): Konzern-Kennzahlen aus dem ESEF-Jahresfinanzbericht des Emittenten (scripts/official-filings/de-esef-facts.mjs).
     Nur Werte mit bestandener Plausibilitätsprüfung; geladen erst auf einer Europa-Aktienseite ohne Basiszahlen. */
  let esefPromise=null;
  function esefFacts(box,id,active){
    esefPromise=esefPromise||fetch('/discover/data/europe-esef/facts.json',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null);
    esefPromise.then(d=>{
      const row=d&&d.schema==='vu-europe-esef-facts-1'&&(d.rows||[]).find(r=>r.securityId===id&&r.status==='PLAUSIBLE');
      if(!row||!active()||!box.isConnected)return;
      const labels={revenue:'Umsatz',netIncome:'Konzernergebnis',operatingCashFlow:'Operativer Cashflow'},fy=row.fiscalYearEnd;
      const fmt=(v,c)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:c,notation:'compact',maximumFractionDigits:1}).format(v);
      const list=el('div',{'data-esef-facts':''},row.metrics.map(m=>el('p',{text:labels[m.metric]+' · Geschäftsjahr bis '+fy.slice(8,10)+'.'+fy.slice(5,7)+'.'+fy.slice(0,4)+' · '+fmt(m.value,m.currency)+' (Vorjahr '+fmt(m.priorValue,m.currency)+') · Konzern'})));
      const src=el('p',{},[document.createTextNode('Quelle: '),el('a',{href:row.sourceDocument,text:'ESEF-Jahresfinanzbericht des Unternehmens',target:'_blank',rel:'noopener noreferrer'}),document.createTextNode('. Nur Kennzahlen, automatisch auf Plausibilität geprüft. Keine Bewertung, keine Quant-Freigabe.')]);
      box.querySelectorAll('p').forEach(p=>p.remove());box.append(list,src);
    });
  }
  /* Fundamentaldaten je Aktie aus dem Europa-Erzeuger; fehlt die Datei (404) oder ist sie ungültig, bleibt die Seite ohne. */
  const fundamentalsCache=new Map();
  function europeFundamentals(id){
    if(!/^[A-Za-z0-9_.-]+$/.test(id))return Promise.resolve(null);
    if(!fundamentalsCache.has(id))fundamentalsCache.set(id,fetch('/discover/data/europe/fundamentals/'+encodeURIComponent(id)+'.json',{credentials:'same-origin'})
      .then(r=>r.ok?r.json():null).then(d=>d&&typeof d==='object'?d:null).catch(()=>null));
    return fundamentalsCache.get(id);
  }
  /* Sektor und Branche (discover/data/europe/classification.json, Taxonomie wie die US-Aktien), einmal je Sitzung. */
  let classificationPromise=null;
  function europeClassification(){
    classificationPromise=classificationPromise||fetch('/discover/data/europe/classification.json',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null);
    return classificationPromise;
  }
  /* „Ebenfalls im DAX“ (statt „Gleiches Thema“, das für Europa noch keine Themen hat): Karten wie die Europa-Liste, nach dem Kapitelblock. */
  async function indexPeers(root,id,product,detail,active){
    if(typeof product.sameIndex!=='function')return;
    const peer=product.sameIndex(id,8);if(!peer.ids.length)return;
    const label=((detail.indexMemberships||[]).find(x=>x.indexId===peer.index)||{}).shortLabel||peer.index;
    let result;try{result=await product.browse({offset:0,limit:8,ids:peer.ids});}catch(_){return;}
    if(!active()||result.state!=='AVAILABLE'||!result.data.cards.length)return;
    /* Poster wie „Mehr wie …“ auf der US-Seite (Logo, Name, Kürzel, Veränderung 12 Monate), Kennzahl aus derselben Regel wie die Aktienseite. */
    const U=global.VUUI,E=D.EuropeDetail,N=global.VUStockNavigator;if(!U||!E)return;
    const rail=el('div',{class:'dv3-rail dv3-posters',role:'list'});
    result.data.cards.forEach(c=>{
      const r=E.metricsFromCloses(c.priceSeries&&c.priceSeries.points).metrics.return12M,full=String(c.companyName||c.symbol).replace(/\s+(Aktiengesellschaft|AG|SE|KGaA)$/i,''),name=N&&N.shortName?N.shortName(full):full;
      const box=el('div',{class:'dr-poster',role:'listitem','data-security-id':c.securityId});
      box.innerHTML='<a class="dr-poster__a" href="'+c.href+'">'+U.logo(c.logoKey||c.symbol,{logo:Boolean(c.logoKey)})+'<b class="dr-poster__n"></b><span class="dr-poster__t"></span><span class="dr-poster__ch"></span><span class="dr-poster__v">'+U.chg(typeof r==='number'?r*100:null,{digits:0})+'<small>12 Mon.</small></span></a>';
      box.querySelector('.dr-poster__n').textContent=name;box.querySelector('.dr-poster__t').textContent=c.symbol;
      box.querySelector('a').setAttribute('aria-label',name+' ('+c.symbol+')');
      rail.append(box);
    });
    const all=['DAX','MDAX','SDAX','TecDAX'].includes(peer.index)?'#/c/EUROPE/de':'#/c/EUROPE/all';
    const sec=el('section',{class:'dv3-sec dv3-next','data-next':'sameIndex','aria-label':'Ebenfalls im '+label},[el('div',{class:'vu-sect'},[el('h2',{text:'Ebenfalls im '+label}),el('a',{href:all,text:'Alle'})]),el('p',{class:'dv3-sub',text:'Weitere Aktien aus demselben Index · 12 Monate'}),rail]);
    const titel=root.querySelector('.dv3-titel');
    if(titel)titel.append(sec);else{const profi=root.querySelector('.dv3-profi');if(profi)profi.before(sec);else root.append(sec);}
  }
  async function render(root,{parts,ctx,route,active,message}) {
    if(!D.europeProduct){await ensureLoader();if(D.europePublicLoader){try{await D.europePublicLoader.connect();}catch(_){}}}
    if(!active())return;
    const product=D.europeProduct;
    if(!product){message(root,'Europa noch nicht verfügbar','Dieses Universum ist noch nicht freigegeben.');return;}
    if(parts[0]==='s'){
      const id=decodeURIComponent(parts[2]),result=await product.detail(id);if(!active())return;
      if(result.state!=='AVAILABLE'&&result.withheld){const w=result.withheld;message(root,w.name+(w.ticker?' · '+w.ticker:''),w.message+' '+w.reason);
        const box=root.querySelector('p')||root;box.setAttribute&&box.setAttribute('data-withheld',w.reasonClass);document.title=w.name+' — Discover';return;}
      if(result.state!=='AVAILABLE'){message(root,'Aktie derzeit nicht verfügbar','Identität, Datenqualität oder Anzeigerechte sind noch nicht freigegeben.');return;}
      /* Fundamentaldaten je Aktie (discover/data/europe/fundamentals/<securityId>.json, Form wie die US-Aktiendatei), wenn vorhanden. */
      const [fdoc,cls]=await Promise.all([europeFundamentals(id),europeClassification()]);if(!active())return;
      const E=D.EuropeDetail,base=E&&fdoc&&result.data.europeDetailVersion?E.enrich(result.data,{fundamentalsDoc:fdoc}):result.data,detail=E&&E.applyClassification?E.applyClassification(base,cls):base;root.classList.add('dx-detail');
      D.Views.Detail.render(root,detail,Object.assign({},ctx,{universeId:'EUROPE'}));
      /* Lange europaeische Namen ("AKTIENGESELLSCHAFT") umbrechen statt seitlich abzuschneiden - im einheitlichen Aktienkopf (ui/stock-head.js) wie im alten Kopf. */const title=root.querySelector('.vu-shead-name, .dx-dhero-title h1');if(title)title.style.overflowWrap='anywhere';
      /* Owner 19.12.2026 („genauso wie NVIDIA“): keine grauen Platzhalter mehr auf der Seite. Was es zu Quant, Technik und Basiszahlen
         zu sagen gibt, steht in „Alle Kennzahlen“ (PRO) wie die übrigen Profi-Abschnitte; die Hinweise zu Vorschau und Verzögerung bleiben sichtbar. */
      const profi=root.querySelector('.dv3-profi');
      const states=el('section',{class:'dx-chapter','aria-label':'Verfügbarkeit der Analysen'},[
        el('p',{text:detail.quantMessage}),el('p',{text:detail.technicalMessage})]);
      const notes=[];
      if(detail.privatePreview)notes.push(el('p',{class:'dx-intraday-note',text:detail.disclaimer}));
      if(detail.freshness==='DELAYED'||detail.freshness==='STALE')notes.push(el('p',{class:'dx-intraday-note',text:'Verzögerter Tagesschlusskurs vom '+detail.asOf+'. Kein Echtzeitkurs.'}));
      if(notes.length){const chart=root.querySelector('.dx-chapter--chart');if(chart)chart.after(...notes);else root.append(...notes);}
      const facts=detail.cardFundamentals||{metrics:[]},basis=el('section',{class:'dx-chapter','aria-label':'Fundamentale Basisinformationen'},[el('h2',{text:'Fundamentale Basisinformationen'})]);
      if(facts.metrics&&facts.metrics.length){
        const labels={revenue:'Umsatz',netIncome:'Gewinn',operatingCashFlow:'Operativer Cashflow'};
        facts.metrics.forEach(m=>{const row=el('p',{},[document.createTextNode(labels[m.metric]+' · Geschäftsjahr '+m.fiscalYear+' · '+new Intl.NumberFormat('de-DE',{style:'currency',currency:m.currency,notation:'compact',maximumFractionDigits:1}).format(m.value)+' · Konzernzahlen · '),el('a',{href:m.sourceDocument,text:m.source+'-Quelle',target:'_blank',rel:'noopener noreferrer'})]);basis.append(row);});
        basis.append(el('p',{text:'Basisinformationen zum Unternehmen. Keine Bewertung oder Quant-Freigabe.'}));
      }else{basis.hidden=true;basis.append(el('p',{text:'Fundamentale Basisdaten für diese Aktie noch nicht verfügbar.'}));esefFacts(basis,id,()=>{const ok=active();if(ok)basis.hidden=false;return ok;});}
      if(profi){profi.append(states,basis);}
      else{const analysis=root.querySelector('.dx-analyse');if(analysis)analysis.before(states);else root.append(states);states.after(basis);}
      indexPeers(root,id,product,detail,active);
      watchButton(root,id,product,detail.symbol,detail.instrumentId||null);document.title=(detail.companyName||detail.symbol)+' — Discover';
    }else if(parts[0]==='watchlist'){
      document.title='Watchlist — Discover — Vision Universe®';
      root.append(el('p',{class:'v2-eyebrow',text:'Deine Auswahl'}),el('h1',{text:'Watchlist'}));
      const result=await product.saved();if(!active())return;
      const members=result.data.members,list=el('div',{class:'v2-watch-list'});root.append(list);
      if(!members.length)list.append(el('p',{class:'v2-lead',text:'Noch keine europäischen Aktien gespeichert.'}));
      members.forEach(member=>{
        const title=member.state==='AVAILABLE'||member.reasonClass?(member.name||member.ticker):'Gespeicherter Titel derzeit nicht verfügbar';
        const label=member.href?el('a',{href:member.href,text:title}):el('span',{text:title});
        const parts=[label];if(member.reasonClass)parts.push(el('span',{text:member.message+' '+member.reasonText}));
        const row=el('div',{class:'v2-watch-row'},parts.concat([el('button',{type:'button',text:'Entfernen','aria-label':title+' aus Watchlist entfernen'})]));
        if(member.reasonClass)row.setAttribute('data-withheld',member.reasonClass);
        row.querySelector('button').onclick=()=>{product.remove(member.securityId);route();};list.append(row);
      });
    }else{
      /* Auswahl Deutschland (#/c/EUROPE/de): Emittentenland DE aus der globalen Projektion, Reihenfolge des Katalogs. */
      const germany=parts[2]==='de';let ids;
      if(germany){try{ids=(await D.GlobalUniverse.browse('DE',0,5000)).filter(d=>d.region==='EUROPE').map(d=>d.securityId);}catch(_){ids=null;}if(!active())return;
        if(!ids||!ids.length){message(root,'Deutsche Aktien derzeit nicht verfügbar','Die Liste konnte nicht geladen werden. Die Suche bleibt erreichbar.');return;}}
      const result=await product.browse({offset:0,limit:48,ids});if(!active())return;
      if(result.state!=='AVAILABLE'){message(root,'Europa noch nicht verfügbar','Geprüfte Daten und Anzeigerechte werden vor der Freigabe benötigt.');return;}
      const grid=D.Cards.grid(result.data.cards,{universeId:'EUROPE'});
      grid.querySelectorAll('.dx-poster').forEach(card=>card.removeAttribute('aria-label'));
      document.title=(germany?'Deutsche Aktien':'Europäische Aktien')+' — Discover — Vision Universe®';
      const chips=el('nav',{class:'vu-chips','aria-label':'Auswahl','data-europe-filter':''},[['all','Ganz Europa'],['de','Deutschland']].map(([k,label])=>el('a',{class:'vu-chip',href:'#/c/EUROPE/'+k,text:label,'aria-current':(k==='de')===germany?'page':null})));
      root.append(el('h1',{text:germany?'Deutsche Aktien':result.data.title}),el('p',{class:'v2-lead',text:result.data.total+' Aktien · '+(germany?'Unternehmen mit Sitz in Deutschland, Kurse in Euro. Tagesschlusskurse · unbereinigt.':result.data.rule)+' Einzelne fehlende Schlusskurse sind aus einer zweiten Quelle ergänzt (nur Schlusskurs), längere Lücken bleiben offen.'}),chips,grid);
      // Nicht freigegebene Aktien bleiben sichtbar, gekennzeichnet und ohne Kurs.
      const held=el('section',{class:'v2-watch-list','aria-label':'Aktien ohne geprüfte aktuelle Kurse','data-europe-withheld':''},[el('h2',{text:'Ohne geprüfte aktuelle Kurse'})]);
      const addHeld=list=>{(list||[]).forEach(w=>held.append(withheldRow(w)));held.hidden=held.childElementCount<2;};
      addHeld(result.data.unavailable);root.append(held);
      let offset=result.data.nextOffset;
      if(offset!==null){const more=el('button',{type:'button',class:'v2-button',text:'Weitere Aktien'});root.append(more);
        more.onclick=async()=>{more.disabled=true;try{const next=await product.browse({offset,limit:48,ids});if(!active())return;
          if(next.state!=='AVAILABLE'){more.textContent='Weitere Aktien derzeit nicht verfügbar';return;}
          const extra=D.Cards.grid(next.data.cards,{universeId:'EUROPE'});extra.querySelectorAll('.dx-poster').forEach(card=>card.removeAttribute('aria-label'));held.before(extra);addHeld(next.data.unavailable);
          offset=next.data.nextOffset;if(offset===null)more.remove();D.Cards.revealOnScroll(extra);
        }finally{more.disabled=false;}};}
    }
  }
  D.EuropeView={navigationAllowed,attachApp,bindRoute,handles,loadIndex,render};
})(typeof globalThis!=='undefined'?globalThis:this);
