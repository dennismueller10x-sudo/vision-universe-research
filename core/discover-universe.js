/* One canonical search document per security and primary listing. No rankings,
 * analytics admission, price-provider calls or identity inference from names. */
/* Die Suche selbst (Rangfolge, Tippfehler, Kennungen) steht in core/search.js – eine Logik für alle Suchfelder. */
(function(root,factory){'use strict';var api=factory(typeof module==='object'&&module.exports?require('./search.js'):root.VUCore&&root.VUCore.Search);if(typeof module==='object'&&module.exports)module.exports=api;root.VUCore=root.VUCore||{};root.VUCore.DiscoverUniverse=api;})(typeof globalThis!=='undefined'?globalThis:this,function(Search){
 'use strict';
 var normalize=Search.normalize,companyKey=Search.companyKey;
 // Calendars are immutable, hash-bound contract inputs. Cache only within the
 // exact interval between exchange closes, never across a session boundary.
 var schedules=new WeakMap();
 function sessionState(c,ms){var state=schedules.get(c);if(state&&ms>=state.at&&ms<state.until)return state;var completed=[],dates=new Set(),until=Infinity;for(var row of c.sessions){dates.add(row.date);var close=Date.parse(row.close);if(close<=ms)completed.push(row.date);else if(close<until)until=close;}state={at:ms,until:until,completed:completed,dates:dates,lags:new Map()};schedules.set(c,state);return state;}
 function eligible(doc,authority,now){if(doc.region!=='EUROPE')return true;if(doc.publicationBlocked===true)return false;if(!authority||authority.catalogSha256!==doc.catalogSha256||!authority.allowed)return false;var c=authority.calendar&&authority.calendar.calendars[doc.mic],ms=Date.parse(now||new Date().toISOString());if(!Number.isFinite(ms))return false;var today=new Date(ms).toISOString().slice(0,10);if(!c||c.mic!==doc.mic||c.coverageFrom>today||c.coverageTo<today||!Array.isArray(c.sessions))return false;var state=sessionState(c,ms);if(!state.dates.has(doc.asOf)||!state.completed.length||!Number.isFinite(state.until)||state.completed[state.completed.length-1]<doc.asOf)return false;if(!state.lags.has(doc.asOf))state.lags.set(doc.asOf,state.completed.filter(function(d){return d>doc.asOf;}).length);return state.lags.get(doc.asOf)<=3;}

 /* Reihenfolge bei gleichem Rang: Heimatbörse, dann Titel mit Kurzbeschreibung (bekannte Namen), dann Name; ohne Namen zählt das Kürzel. */
 function label(d){return d.n||d.displaySymbol||d.ticker||d.s||'';}
 function order(a,b){return Number(!!b.homePrimary)-Number(!!a.homePrimary)||Number(!!b.a)-Number(!!a.a)||label(a).localeCompare(label(b),'de')||String(a.securityId).localeCompare(String(b.securityId));}
 function fields(d){return{name:d.n,ticker:d.ticker||d.s,ids:(d.aliases||[]).concat(d.isin||[]),wkn:Search.wknFromIsin(d.isin)};}
 var NOTICE={ISIN:'Zu dieser ISIN ist kein Titel hinterlegt. ISINs liegen derzeit nur für die Europa-Titel vor; US-Aktien findest du über Name oder Kürzel.',WKN:'Zu dieser WKN ist kein Titel hinterlegt. WKNs liegen nur für deutsche Titel vor (aus der ISIN abgeleitet); andere Aktien findest du über Name oder Kürzel.'};
 /** Treffer mit Zusatzangaben: marks[i].fuzzy = ähnliche Schreibweise, marks[i].twin = derselbe Firmenname steht
  *  mit einer zweiten Notierung (anderer Markt) in der Liste; notice = ehrlicher Hinweis bei ISIN/WKN ohne Treffer. */
 function query(index,text,options){var o=options||{},seen=new Set(),entries=index&&index.entries||[];
  var r=Search.find(entries,text,{get:fields,order:order,limit:o.limit||14,fuzzy:o.fuzzy,accept:function(d){if(!d.securityId||!d.listingId||seen.has(d.securityId)||!eligible(d,o.authority,o.now))return false;seen.add(d.securityId);return true;}});
  var docs=r.hits.map(function(h){return h.item;}),keys=docs.map(function(d){return companyKey(d.n);});
  return{entries:docs,marks:r.hits.map(function(h,i){return{fuzzy:h.fuzzy,twin:!!keys[i]&&docs.some(function(d,j){return j!==i&&keys[j]===keys[i]&&d.region!==docs[i].region;})};}),fuzzyOnly:r.hits.length>0&&r.exact===0,kind:r.kind,notice:!r.hits.length&&r.kind?NOTICE[r.kind]:null};}
 function search(index,text,options){return query(index,text,options).entries;}
 function homeCardQuality(c){var hard=[],limited=[],p=c.price&&c.price.value,series=c.priceSeries||{},points=series.points||[],visual=c.visualQualityStatus||c.homeCardQuality&&c.homeCardQuality.visualQualityStatus;
  if(!c.companyName||!c.symbol||!c.securityId)hard.push('IDENTITY_REQUIRED');
  if(!(typeof p==='number'&&Number.isFinite(p)&&p>0)||!c.asOf)hard.push('LATEST_PRICE_REQUIRED');
  if(['MAJOR_GAPS','BROKEN'].includes(visual))hard.push('CHART_CONTINUITY_BLOCKED');
  if(c.region==='EUROPE'&&!['CLEAN','MINOR_GAPS'].includes(visual))hard.push('CHART_CONTINUITY_EVIDENCE_REQUIRED');
  if(!points.length&&!series.path)hard.push('REAL_CHART_REQUIRED');
  if(c.logoQuality==='LOGO_SUSPECT'||c.logoQuality==='LOGO_MISSING')limited.push('SAFE_LOGO_OR_FALLBACK_REQUIRED');
  if(!c.plain?.zahl&&!Number.isFinite(c.metrics?.return12m?.value)&&!(points.length>1&&c.performanceComparable===true))limited.push('MEANINGFUL_PERFORMANCE_REQUIRED');
  if(!c.was&&!c.sector&&!c.plain?.story&&!c.cardFundamentals?.metrics?.length)limited.push('ADDITIONAL_CONTENT_REQUIRED');
  return {status:hard.length?'HOME_CARD_BLOCKED':limited.length?'HOME_CARD_LIMITED':'HOME_CARD_READY',reasonCodes:hard.concat(limited),visualQualityStatus:visual||'EXISTING_US_CANONICAL_CHART'};
 }
 return {normalize:normalize,companyKey:companyKey,search:search,query:query,eligible:eligible,homeCardQuality:homeCardQuality};
});
