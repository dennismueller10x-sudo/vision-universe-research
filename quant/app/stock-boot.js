/* Early C04/C05 from the validated public-service delivery view. The full
   router adopts these nodes; it still reads and validates its normal data. */
(function (w) {
  'use strict';
  var doc=w.document;
  if(!w.VUQuantHeadDeliveryEnabled||!doc||!w.VUCore||!w.VUCore.StockContext||!w.VUStockNavigator)return;
  var isHome=(!w.location.hash||/^#\/?$/.test(w.location.hash))&&!/[?&]view=/.test(w.location.search);
  if(isHome&&w.VUQuantHomeIntro){
    var home=null,active=true;
    w.VUQuantBoot={takeMain:function(root){return active&&home&&home.main.parentNode===root?home.main:null;},get:function(t,main){return active&&t==='home'&&home&&home.main===main&&home.page.isConnected?home:null;}};
    function mountHome(){
      var root=doc.getElementById('qx-app');if(!root)return false;
      var main=root.querySelector('main')||el('main','qx-main'),page=el('div','q-home vu-ui qv3 qk qk2 qp');
      main.id='qx-main';main.tabIndex=-1;page.innerHTML=w.VUQuantHomeIntro;var intro=page.firstElementChild;
      var regime=null;if(w.VUQuantHomeRegime){regime=el('div','qp-px');regime.id='qp-heute';regime.innerHTML=w.VUQuantHomeRegime;page.appendChild(regime);}
      /* Ladezeit-Monitor 28.12.2026 (nach #3292): bei leerer Merkliste stehen „Heute im Markt“ (Titel, Platz der Kacheln) und die
         leere Landkarte schon im ersten Bild, an der Stelle und in der Groesse, die pages.js#home danach zeichnet (Bausteine aus
         pages.js, scripts/vu2/build-release.mjs#quantHomeRest). Sonst - Merkliste unbekannt oder belegt - der bisherige Platzhalter. */
      var rest=w.VUQuantHomeRest,emptyWatch=false;
      if(regime&&rest&&rest.keys)try{emptyWatch=rest.keys.every(function(k){var v=w.localStorage.getItem(k);if(v==null)return true;v=JSON.parse(v);return Array.isArray(v)&&!v.length;});}catch(e){emptyWatch=false;}
      if(emptyWatch){
        var today=el('div','qk-today-host');today.setAttribute('aria-busy','true');today.innerHTML=rest.today;
        var map=el('div');map.id='qp-karte';map.innerHTML=rest.map;
        page.append(el('div'),today,el('div'),map);
      }
      var pending=el('div','vu-skeleton');pending.setAttribute('aria-hidden','true');pending.style.height='180px';pending.append(el('i'),el('i'),el('i'));page.appendChild(pending);
      main.replaceChildren(page);if(!main.parentNode)root.appendChild(main);home={main:main,page:page,intro:intro,regime:regime};return true;
    }
    if(!mountHome()){var homeObserver=new MutationObserver(function(){if(mountHome())homeObserver.disconnect();});homeObserver.observe(doc.documentElement,{childList:true,subtree:true});}
    w.addEventListener('hashchange',function(){if(w.location.hash&&!/^#\/?$/.test(w.location.hash))active=false;});return;
  }
  var parsed=w.VUCore.StockContext.parse(w.location.href);
  if(!parsed||parsed.product!=='quant'||!/^#\/aktie\/[A-Z0-9.-]{1,12}(?:$|\?)/i.test(w.location.hash))return;
  var ticker=parsed.ctx.ticker,view=null,live=true;
  function el(tag,cls,text){var n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function style(){
    var meta=doc.querySelector('meta[name="vu-release"]'),id=meta&&meta.getAttribute('content'),product=meta&&meta.getAttribute('data-product');
    if(!/^[0-9a-f]{8,64}$/.test(id||'')||!/^[a-z0-9-]{1,32}$/.test(product||''))id=null;
    var preload=doc.querySelector('link[data-vu-stock-style]');
    var href=preload?preload.href:'/quant/app/stock.css'+(id?'?v='+id:'');
    return new Promise(function(resolve){var link=doc.createElement('link');link.rel='stylesheet';link.href=href;link.onload=function(){resolve(true);};link.onerror=function(){resolve(false);};doc.head.appendChild(link);});
  }
  var api={ticker:ticker,styleReady:style(),get:function(t,main){return live&&t===ticker&&view&&!view.authoritative&&view.main===main&&view.article.isConnected?view:null;},takeMain:function(root){return live&&view&&view.main.parentNode===root?view.main:null;}};
  w.VUQuantBoot=api;
  var key=w.VUCore.Identity.shardKey(ticker);
  /* Ladezeit (23.11.2026): Die Daten DIESER Aktie werden schon waehrend des Buendels geholt, nicht erst nach dessen Ausfuehrung
     (vorher eine Kette von rund 15 Abrufen hintereinander, 4,6 bis 7,4 s). quant/ui/shell.js#loadJSON und #loadCompressedJSON
     uebernehmen den Abruf aus window.__vuEarly (gleiche URL, gleiches cache:'no-cache', gleiche Anmeldedaten: ein Abruf, kein zweiter).
     Nur Pfade, die quant/api/product-services.js fuer jede Aktie selbst abruft (Test quant/tests/stock-early.test.mjs).
     Nicht gebrauchte Abrufe verfallen nach 30 s wie im Seitenkopf.
     Prüfung 29.11.2026: Die Kursansicht golden-preview/daily/<id>.chart.json gibt es nur für die Titel mit voller Historie
     (development-preview.json#fullHistory). Der Vorab-Abruf kennt diese Liste nicht und fragte sie für jede Aktie an (404):
     er entfällt hier; product-services.js ruft sie für die Titel der Liste selbst ab. */
  var warmLater=null;
  (function warm(){
    var map=w.__vuEarly=w.__vuEarly||{},tech=(ticker+'_').slice(0,2).replace(/[^A-Z0-9._-]/g,'_'),P='/quant/data/';
    function go(path){
      if(map[path])return;var f=fetch(path,{cache:'no-cache',priority:'low'});f.catch(function(){});map[path]=f;
      setTimeout(function(){if(map[path]===f)delete map[path];},30000);
    }
    [P+'universe/instruments/'+key+'.json',P+'universe/capability-shards/'+key+'.json',P+'market/factors/product-shards/'+key+'.json',
     P+'product/universe-list-shards/'+key+'.json',P+'product/setup-observations-v1/'+tech+'.json.gz',P+'product/radar-ticker-v1/'+tech+'.json.gz'].forEach(go);
    /* Ladezeit 11.12.2026: Die vier grossen Abrufe (Signale ~114 KB, Muster, Faktor-Belege, Discover-Seite; zusammen ~170 KB) liest erst
       das Aktienpaket (~4,4 s). Sie teilten sich die Leitung mit stock.css, auf das der Kurs im Kopf (LCP) wartet (Monitor 4x 2580-2600 ms,
       stock.css 7,6 KB brauchte 530 ms). Sie starten jetzt, sobald Kopfdaten und Stile da sind (unten nach data).
       Ladezeit 29.12.2026 (Profil früh, page-stock.js#earlyProfile): die Signaldatei (~115 KB) holt die Seite selbst nach dem Bündel.
       Vorab geladen teilte sie sich die Leitung mit Bündel und Aktienpaket, auf die das Profil wartet (lokal Profil 6,5 -> 5,95 s,
       vollständige Seite +0,1 s). */
    warmLater=function(){
      ['/discover/data/stocks/US_REAL/'+ticker+'.json',P+'product/pattern-match-v1/'+tech+'.json.gz',P+'product/factor-evidence-v1/'+tech+'.json.gz'].forEach(go);
    };
  })();
  var data=fetch('/quant/data/product/stock-head-v1/'+key+'.json',{cache:'no-cache',credentials:'omit',priority:'high'}).then(function(r){if(!r.ok)throw Error('HEAD_UNAVAILABLE');return r.json();}).then(function(d){
    var record=d&&d.entries&&d.entries[ticker];
    if(d.schema!=='quant-stock-head-view-1'||! /^[0-9a-f]{16}$/.test(d.version||'')||d.shard!==key||!record||record.ticker!==ticker||record.masterMemberId!==parsed.ctx.securityId||!Number.isFinite(record.price&&record.price.value)||!/^\d{4}-\d{2}-\d{2}$/.test(record.asOf)||record.asOf>new Date().toISOString().slice(0,10))throw Error('HEAD_CONTRACT');
    return record;
  });
  data.catch(function(){});
  Promise.all([data.catch(function(){}),api.styleReady]).then(function(){warmLater();});
  /* Variante G (Ladezeit-Monitor 13.12.2026, CLS): Platz der Box „Vorbörse“/„Nachbörse“ schon im frühen Kopf reservieren, statt sie später
   einzuschieben. Nur Platzhalter; assets/vu-day-chart.js#headBox übernimmt dieses Element (gleiche Kennung) und füllt es. Außerhalb der
   Hauptsitzung (New York, Mo–Fr 09:30–16:00; Feiertage entscheidet danach headBox) und nur auf den eigenen Adressen (dort kommen Kurse). */
function dayBoxSlot(headEl,priceBox,ticker){try{
  if(!priceBox||!/^https:\/\/(research\.|www\.)?visionuniverse\.de$/.test(location.origin))return;
  var p={};new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).forEach(function(x){p[x.type]=x.value;});
  var m=(+p.hour%24)*60+ +p.minute,wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),werktag=wd>=1&&wd<=5;
  if(werktag&&m>=570&&m<960)return;
  var vor=(werktag&&m<570)||(wd>=0&&wd<=4&&m>=1200);
  var box=document.createElement('div');box.className='vu-day-box';box.setAttribute('data-vu-day-box',String(ticker).toUpperCase());box.setAttribute('data-pending','');box.setAttribute('role','status');
  box.style.cssText='display:flex;align-items:baseline;justify-content:flex-start;gap:10px;white-space:nowrap;overflow:hidden;margin:10px 0 0;padding:10px 14px;border-radius:14px;box-sizing:border-box;width:100%;max-width:520px;min-height:42px;background:var(--vu-day-box,#141414)';
  box.innerHTML='<span class="vu-day-box-k">'+(vor?'Vorbörse':'Nachbörse')+'</span><span class="vu-day-box-v"><b>–</b></span>';
  priceBox.parentNode.insertBefore(box,priceBox.nextSibling);
}catch(e){/* ohne Platzhalter weiter */}}
function mount(){
    var root=doc.getElementById('qx-app');if(!root||!live)return false;
    /* Klickentwurf 17.11.2026: die Modul-Aktienseite zeigt die Reiterzeile des Rahmens nicht (page-stock.js setzt dasselbe). */
    doc.documentElement.setAttribute('data-vu-tabs','inhalt');
    var main=root.querySelector('main');if(!main){main=el('main','qx-main');root.appendChild(main);}main.id='qx-main';main.tabIndex=-1;main.setAttribute('aria-busy','true');main.dataset.view='aktie';main.dataset.ready='false';
    var article=el('article','qx-stock q-stock qv-stock'),heroHost=el('div','qx-hero-host'),hero=el('div','qx-stock-hero qv-head'),body=el('div','qx-body-host');
    heroHost.setAttribute('aria-busy','true');heroHost.appendChild(hero);
    var layout=el('div','qx-stock-layout qv2-overview'),chart=el('section','qc-chart'),line=el('p','qc-head'),box=el('div','vu-chart vu-chart--bleed qc-box'),plot=el('div','qc-plot qx-boot-plot'),ranges=el('div','vu-ranges qc-ranges qx-boot-ranges'),about=el('div','qc-about qx-boot-about'),card=el('section','qx-glance qv-glance qv2-glance');
    /* Ladezeit-Monitor 28.12.2026 (nach #3292): am Handy steht der Kurs-Chart nicht mehr oben im Ueberblick (page-stock.js: Profil zuerst,
       der Chart folgt weiter unten); der fruehe Platzhalter dafuer schob das Profil 270 px nach unten und verschwand dann. Am Handy nur noch die Karte. */
    var narrow=w.matchMedia('(max-width:760px)').matches;
    chart.setAttribute('aria-hidden','true');plot.style.height=narrow?'180px':'300px';box.appendChild(plot);ranges.style.height='44px';about.style.height='44px';chart.append(line,box,ranges,about);if(narrow)layout.append(card);else layout.append(chart,card);body.appendChild(layout);article.append(heroHost,body);main.replaceChildren(article);
    view={ticker:ticker,main:main,article:article,heroHost:heroHost,hero:hero,bodyHost:body,headApi:null,question:null,authoritative:false};
    Promise.all([data,api.styleReady]).then(function(values){
      var record=values[0];if(!values[1]||!live||!article.isConnected||view.authoritative)return;view.record=record;/* page-stock.js#earlyProfile: Name, Branche, profile */
      var action=el('span','qx-boot-action');action.setAttribute('aria-hidden','true');action.style.cssText='display:block;width:46px;height:46px;border-radius:50%;background:var(--vu-hair)';
      var head=w.VUStockNavigator.head(hero,{ctx:parsed.ctx,current:'quant',name:record.name,price:record.price,back:{href:'#/aktien',label:'Aktien'},actions:action});view.headApi=head;
      /* Vorläufiger Sitzungskurs, solange der amtliche Schluss der Sitzung fehlt (Owner-Lesart 11.12.2026, core/session-quote.js); gilt auch für den Kopf, den page-stock.js übernimmt. */
      /* Variante G (12.12.2026): alle Welten wieder mit dem vorläufigen Kurs (Ende des Rückfalls vom 12.12.2026). */var SQ=w.VUCore&&w.VUCore.SessionQuote;if(SQ&&SQ.attach)SQ.attach(head,ticker,record.price,{waitSource:4000});/* Quelle: Tagesverlauf-Hub des Aktienpakets (registerSource), kein eigener Abruf - Anfrage-Budget stock */var quote=head.el.querySelector('.vu-shead-pricebox');dayBoxSlot(head.el,quote,ticker);quote.classList.add('qx-quote','q-stock-price');quote.setAttribute('aria-live','polite');
      var meta=head.el.querySelector('.vu-shead-meta'),SN=w.VUStockNavigator,rest=SN.subLine&&SN.shortName?SN.subLine(record.name,SN.shortName(record.name),'',null)[0]:null,dot=function(){meta.appendChild(doc.createTextNode(' · '));};meta.classList.add('qx-stock-id');meta.replaceChildren();if(rest){meta.appendChild(el('span','',rest));dot();}meta.appendChild(el('b','',ticker));if(record.industry){dot();meta.appendChild(el('span','',record.industry));}
      var kinds={ETF:'ETF',PREFERRED:'Vorzugsaktie',ADR:'ADR (Hinterlegungsschein)'};
      if(record.securityType&&record.securityType!=='COMMON_STOCK'){dot();meta.appendChild(el('span','dx-index-badge qx-tag',kinds[record.securityType]||'keine Stammaktie'));}
      if(record.listingCount>1){dot();meta.appendChild(el('span','dx-index-badge qx-tag','eine von '+record.listingCount+' Aktiengattungen'));}
      /* Mit Profil (stock-head-view.mjs#projectStockHead: profile) zeichnet page-stock.js#profileCard als Erstes „Das Profil“ mit der
         Rang-Basis; der Fruehstart setzt genau diesen Kopf und haelt den Platz der Profil-Kachel frei (Ladezeit-Monitor 28.12.2026). */
      var profile=record.profile&&typeof record.profile==='object'?record.profile:null,total=profile&&Number.isFinite(profile.total)&&profile.total>0?profile.total:null;
      if(profile&&narrow){
        card.classList.add('qx-verdict-card');var prof=el('div','qv3-profile qk-profile'),sh=el('div','qk-sh qv3-profile-h');
        sh.append(el('h2','','Das Profil'),el('span','','0–100'+(total?' · Stufe nach Rang unter bis zu '+total.toLocaleString('de-DE'):'')));
        var tile=el('div','vu-skeleton qx-boot-profile');tile.setAttribute('aria-hidden','true');tile.append(el('i'),el('i'),el('i'));prof.append(sh,tile);card.appendChild(prof);
      }else{
      var question=el('h2',record.questionClass,record.question);view.question=question;
      if(record.questionClass==='qv3-step-q'){var kicker=el('p','qv3-step-k');kicker.appendChild(el('span','','Überblick'));card.appendChild(kicker);}card.appendChild(question);
      var skeleton=el('div','vu-skeleton');skeleton.setAttribute('aria-hidden','true');skeleton.append(el('i'),el('i'),el('i'));card.appendChild(skeleton);
      }
      heroHost.setAttribute('aria-busy','false');main.setAttribute('aria-busy','false');doc.title=record.name+' ('+ticker+') – Quant-Analyse · Vision Universe®';
    }).catch(function(){/* Full router retains the existing error/retry path. */});
    return true;
  }
  if(!mount()){
    var observer=new MutationObserver(function(){if(mount())observer.disconnect();});observer.observe(doc.documentElement,{childList:true,subtree:true});
  }
  w.addEventListener('hashchange',function(){if(!view||!view.authoritative){var H=doc.documentElement;if(!/^#\/aktie\/[^/?]+(?:\?|$)/i.test(w.location.hash)&&H.getAttribute('data-vu-tabs')==='inhalt')H.removeAttribute('data-vu-tabs');}if(!/^#\/aktie\//i.test(w.location.hash)||w.VUCore.StockContext.parse(w.location.href)?.ctx.ticker!==ticker){live=false;if(view&&!view.authoritative&&view.headApi)view.headApi.dispose();}});
})(typeof window!=='undefined'?window:globalThis);
