/* Datenbild einer Company-Intelligence-Lieferung (seit 13.12.2026 eigenes Modul; vorher in ui/stock-section.js).
   Reine Funktion ohne DOM: die Vollpruefung jeder Generation (scripts/company_intelligence/universe-contract.mjs)
   gleicht damit die Modul-Freigaben ab. Angezeigt werden die Daten in der Aktienanalyse (aktie/unternehmen.js). */
(function(g){
'use strict';
const labels={revenue:'Umsatz',eps_diluted:'Gewinn je Aktie (verwässert)',gross_margin:'Bruttomarge',operating_margin:'Operative Marge',free_cash_flow:'Freier Cashflow',net_income:'Nettogewinn',revenue_growth:'Umsatzwachstum',shares_outstanding:'Aktienanzahl',total_debt:'Schulden',cash_and_equivalents:'Liquide Mittel'};
const bases={PREVIOUS_QUARTER_YOY_GROWTH:'Wachstumsrate des Vorquartals',PREVIOUS_YEAR:'Vorjahr',YEAR_AGO_QUARTER:'Vorjahresquartal'};
function knownDate(item){return item.publishedAt||item.publishedDate||item.date||null;}
function freshness(value,now){
 const date=value&&Date.parse(value);if(!Number.isFinite(date))return 'UNDATED';if(date>now)return 'FUTURE';
 const age=/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(new Date(now).toISOString().slice(0,10))-date:now-date;return new Date(date).toISOString().slice(0,10)===new Date(now).toISOString().slice(0,10)?'TODAY':age<=7*86400000?'7_DAYS':age<=30*86400000?'30_DAYS':age<=90*86400000?'90_DAYS':'OLDER';
}
function storyUrl(item){return item.canonicalUrl||item.earningsReleaseUrl||item.sourceUrl;}
function viewModel(payload,now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10),seen=new Set();
 const stories=[...(payload.news||[]),...(payload.materialEvents||[]).filter(e=>['HIGH','CRITICAL'].includes(e.importance)),...(payload.earnings||[]).filter(e=>!e.isAmendment&&['EARNINGS_PUBLISHED','PERIODIC_REPORT_PUBLISHED'].includes(e.eventType))]
  .filter(e=>{const key=g.VUCompanyIntelligence.safeLink(storyUrl(e));if(e.companyId&&e.companyId!==payload.companyId||!key||seen.has(key))return false;seen.add(key);return true;})
  .sort((a,b)=>(knownDate(b)||'').localeCompare(knownDate(a)||''));
 const recent=stories.filter(e=>['TODAY','7_DAYS','30_DAYS','90_DAYS'].includes(freshness(knownDate(e),now)));
 const archive=stories.filter(e=>['OLDER','UNDATED'].includes(freshness(knownDate(e),now)));
 const f=payload.latestFinancials,metrics=['revenue','eps_diluted','free_cash_flow','gross_margin','operating_margin','net_income','cash_and_equivalents','total_debt'].filter(k=>Number.isFinite(f?.metrics?.[k]?.current?.value)).slice(0,5);
 const changes=(f?.whatChanged||[]).filter(c=>c.metric!=='shares_outstanding'&&labels[c.metric]&&bases[c.comparison]&&((Number.isFinite(c.previous)&&Number.isFinite(c.current))||(c.unit==='percentage_points'&&Number.isFinite(c.absolute))));
 const priorities=['revenue_growth','gross_margin','free_cash_flow','revenue','net_income','operating_margin','eps_diluted','cash_and_equivalents','total_debt'];changes.sort((a,b)=>priorities.indexOf(a.metric)-priorities.indexOf(b.metric));
 const upcoming=(payload.events||[]).filter(e=>activeEvent(e,now,today)&&['CONFIRMED','ESTIMATED'].includes(e.confirmationStatus)).sort((a,b)=>(a.startsAt||a.date||a.dateStart||'').localeCompare(b.startsAt||b.date||b.dateStart||''));
 const confirmed=upcoming.filter(e=>e.confirmationStatus==='CONFIRMED');
 const estimates=upcoming.filter(e=>e.confirmationStatus==='ESTIMATED'&&!confirmed.some(c=>c.eventType==='EARNINGS_SCHEDULED'&&c.companyId===payload.companyId&&e.companyId===payload.companyId&&c.fiscalYear&&c.fiscalQuarter&&c.fiscalYear===e.fiscalYear&&c.fiscalQuarter===e.fiscalQuarter));
 return {recent,archive,metrics,changes:changes.slice(0,4),confirmed:confirmed.slice(0,4),estimates:estimates.slice(0,1)};
}
function activeEvent(e,now,today){
 if(['CANCELLED','CANCELED','WITHDRAWN','POSTPONED'].includes(e.eventStatus)||['CANCELLED','CANCELED'].includes(e.status))return false;
 if(e.startsAt)return Number.isFinite(Date.parse(e.startsAt))&&Date.parse(e.startsAt)>=now;
 return (e.dateEnd||e.date||e.dateStart||'')>=today;
}
const api={viewModel,freshness,knownDate,activeEvent};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
g.VUCompanyIntelligenceViewModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
