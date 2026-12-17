/* Scope reduction is permitted per issuer; systemic collapses are refused. */
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const read=p=>JSON.parse(readFileSync(p));
const digest=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
function masterInstruments(){
 const root=fileURLToPath(new URL('../../quant/data/universe/instruments/',import.meta.url));
 return readdirSync(root).filter(p=>p.endsWith('.json')).flatMap(p=>read(join(root,p)).instruments);
}
/* Register der belegten Tickerwechsel (ADR-009, quant/config/ticker-successions.json, gelesen ueber core/ticker-succession.js; je Eintrag
   gleiche CIK und zitierter Beleg). Nicht lesbar oder formfehlerhaft: leere Liste, also keine Nachfolge erklaert (fail closed).
   Eintraege mit retirePredecessor:false (Vorgaenger bleibt im Produkt) erklaeren nichts. */
export function loadSuccessions(){
 try{
  const require=createRequire(import.meta.url),{tickerSuccessions}=require('../../core/ticker-succession.js');
  const doc=read(fileURLToPath(new URL('../../quant/config/ticker-successions.json',import.meta.url)));
  return Object.values(tickerSuccessions(doc)).filter(e=>e.retirePredecessor!==false);
 }catch{return [];}
}
export function approvedNonEquityPrune(cid,before,after,master){
 // Only a strict subset of unchanged identities can be a pruning operation.
 // Additions, ticker/issuer moves, unexplained disappearance and ID changes
 // retain the original fail-closed guard. Consume the Master; never edit it.
 const key=l=>JSON.stringify([l.symbol,l.instrumentId]),old=new Set(before.map(key)),current=new Set(after.map(key));
 if(!after.length||old.size!==before.length||current.size!==after.length||after.some(l=>!old.has(key(l))))return false;
 const removed=before.filter(l=>!current.has(key(l)));
 if(!removed.length)return false;
 return removed.every(l=>{
  const matches=master.filter(r=>r.instrumentId===l.instrumentId||r.symbol===l.symbol);
  return matches.length===1&&matches[0].instrumentId===l.instrumentId&&matches[0].symbol===l.symbol
   &&matches[0].issuerId===cid&&cid==='iss_cik_'+matches[0].cik
   &&matches[0].productEligibility==='EXCLUDED'
   &&(nonEquityExclusion(matches[0])||endedListingExclusion(matches[0])||dormantListingExclusion(matches[0]));
 });
}
// Zwei erklaerte Abgangsarten, beide nur aus dem Master gelesen (nie editiert): bestaetigt kein Eigenkapital
// (CONFIRMED_NON_EQUITY:<Klasse>) oder bestaetigt beendete Notierung (Teil B3, eligibility-cleanup-2026-11-21:
// CONFIRMED_LISTING_ENDED:MASTER_INACTIVE|ACQUISITION|SUCCEEDED; TICKER_REUSED seit 06.12.2026: SEC-Delisting, Kuerzel traegt ein anderes Papier). Ein Abgang eines Teils der Notierungen eines weiter
// zugelassenen Emittenten ist damit erklaert; Neuzugaenge, Ticker-/Emittentenwechsel und ID-Aenderungen bleiben gesperrt.
const nonEquityExclusion=m=>['DEBT','ETN','RIGHT','WARRANT'].includes(m.securityClass)&&m.productEligibilityReason==='CONFIRMED_NON_EQUITY:'+m.securityClass;
const endedListingExclusion=m=>/^CONFIRMED_LISTING_ENDED:(MASTER_INACTIVE|ACQUISITION|SUCCEEDED|TICKER_REUSED)$/.test(String(m.productEligibilityReason));
// Dritte erklaerte Abgangsart (Owner 29.11.2026): ruhende Notierung, in der Eignung belegt durch die Tagesreihe
// (scripts/market/apply-dormant-listings.mjs: toter Titel FROZEN_CLOSE, Pfennigwert PENNY_PRICE). Dieselben Grenzen wie oben.
const dormantListingExclusion=m=>/^DORMANT_LISTING:(FROZEN_CLOSE|PENNY_PRICE)$/.test(String(m.productEligibilityReason));
/* Belegte Nachfolge (Kuerzelwechsel, Quant-Nachfolgeregister, 8-K mit gleicher CIK): Der Vorgaenger steht im Master als
   EXCLUDED CONFIRMED_LISTING_ENDED:SUCCEEDED und ist im Register der Tickerwechsel (ADR-009) belegt; der Nachfolger, der Nachfolger als ELIGIBLE beim SELBEN Emittenten (issuerId und CIK). Erklaert nur den
   Ersatz, nie ein Wachstum (hoechstens so viele neue wie entfallene Notierungen); unveraenderte Notierungen bleiben identisch.
   Der Master wird nur gelesen. Jede andere Umbelegung bleibt UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING. */
export function approvedSuccession(cid,before,after,master,successions=[]){
 const key=l=>JSON.stringify([l.symbol,l.instrumentId]),old=new Set(before.map(key)),current=new Set(after.map(key));
 if(!after.length||old.size!==before.length||current.size!==after.length)return false;
 const removed=before.filter(l=>!current.has(key(l))),added=after.filter(l=>!old.has(key(l)));
 if(!removed.length||!added.length||added.length>removed.length)return false;
 const row=l=>{const m=master.filter(r=>r.instrumentId===l.instrumentId||r.symbol===l.symbol);return m.length===1&&m[0].instrumentId===l.instrumentId&&m[0].symbol===l.symbol&&m[0].issuerId===cid&&cid==='iss_cik_'+m[0].cik?m[0]:null;};
 return removed.every(l=>{const m=row(l);return m&&m.productEligibility==='EXCLUDED'&&m.productEligibilityReason==='CONFIRMED_LISTING_ENDED:SUCCEEDED';})
  &&added.every(l=>{const m=row(l);return m&&m.productEligibility==='ELIGIBLE';})
  // Belegt im Register (8-K, gleiche CIK): jede entfallene Notierung hat einen Eintrag auf eine der neuen, jede neue ist Ziel eines Eintrags.
  &&removed.every(l=>successions.some(e=>e.fromTicker===l.symbol&&cid==='iss_cik_'+e.cik&&added.some(a=>a.symbol===e.toTicker)))
  &&added.every(a=>successions.some(e=>e.toTicker===a.symbol&&cid==='iss_cik_'+e.cik&&removed.some(l=>l.symbol===e.fromTicker)));
}
/* Belegter Zuwachs (Steuerung 05.12.2026; TCBIO bei iss_cik_0001077428 am 05.12., ATLCL am 03.12.): Eine neue Notierung beim SELBEN
   Emittenten ist erklaert, wenn der Eignungslauf sie belegt aufgenommen hat. Zwei Nachweise, beide nur gelesen:
   (1) Master: genau eine Zeile (instrumentId und Symbol), issuerId === Emittent und CIK, productEligibility ELIGIBLE oder SEPARATE_CLASS;
   (2) Eignungs-Commit: die committete Reconciliation (quant/data/market/security-master/eligibility-reconciliation.json, Erzeuger
       security-master-eligibility.yml) fuehrt fuer dieses Kuerzel einen Wechsel NACH ELIGIBLE oder SEPARATE_CLASS.
   Nur reiner Zuwachs: alle bisherigen Notierungen bleiben identisch, keine entfaellt und keine wechselt die ID. Fehlt der
   Eintrag in der Reconciliation UND in jeder Aufnahmeliste seit der Vergleichsgeneration (loadAdmissions), bleibt es
   UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING (fail closed). */
const ADMITTED=new Set(['ELIGIBLE','SEPARATE_CLASS']);
const eligibilityOf=v=>v&&typeof v==='object'?v.productEligibility??v.product_eligibility:v;
/* Seit der Vergleichsgeneration (Nacharbeit A, Steuerung 05./06.12.2026): Liegt zwischen der letzten gueltigen Generation (Freeze)
   und heute ein zweiter Eignungslauf, hat er die Reconciliation neu geschrieben. Darum zaehlen zusaetzlich die Laeufe in
   quant/data/market/security-master/eligibility-admissions.json (Erzeuger scripts/market/record-eligibility-admissions.mjs,
   Schnittstelle securityMasterAdmissions), deren generatedAt nicht vor `since` (generatedAt der Vergleichsgeneration) und
   innerhalb des Fensters der Datei (windowDays) liegt. Zusammengefasste aeltere Laeufe (compacted) zaehlen nie. Ohne `since`
   nur die heutige Reconciliation (wie bisher, fail closed). */
const ADMISSIONS_FILE=fileURLToPath(new URL('../../quant/data/market/security-master/eligibility-admissions.json',import.meta.url));
export function loadAdmissions({since=null,ledger=ADMISSIONS_FILE,reconciliation=null,now=new Date().toISOString()}={}){
 const out=[];
 try{
  const doc=read(reconciliation||fileURLToPath(new URL('../../quant/data/market/security-master/eligibility-reconciliation.json',import.meta.url)));
  for(const c of doc.changes||[])if(c&&typeof c.ticker==='string'&&ADMITTED.has(eligibilityOf(c.to))&&eligibilityOf(c.from)!==eligibilityOf(c.to))
   out.push({ticker:c.ticker,to:eligibilityOf(c.to),from:eligibilityOf(c.from)??null,reason:c.reason??null,generatedAt:doc.generatedAt??null});
 }catch{}
 const from=Date.parse(since);
 if(!Number.isFinite(from))return out;
 let doc;try{doc=read(ledger);}catch{return out;}
 const days=Number(doc?.windowDays);
 if(doc?.schema!=='vu-eligibility-admissions-1'||!Number.isFinite(days)||days<=0)return out;
 const floor=Math.max(from,Date.parse(now)-days*86400000);
 for(const r of doc.runs||[]){
  const at=Date.parse(r&&r.generatedAt);
  if(!Number.isFinite(at)||at<floor)continue;
  for(const a of r.admissions||[])if(a&&typeof a.ticker==='string'&&ADMITTED.has(a.to))out.push({ticker:a.ticker,to:a.to,from:a.from??null,reason:a.reason??null,generatedAt:r.generatedAt,run:r.sourceRun});
 }
 return out;
}
export function approvedAddition(cid,before,after,master,admissions=[]){
 const key=l=>JSON.stringify([l.symbol,l.instrumentId]),old=new Set(before.map(key)),current=new Set(after.map(key));
 if(!before.length||old.size!==before.length||current.size!==after.length)return false;
 if(before.some(l=>!current.has(key(l))))return false;
 const added=after.filter(l=>!old.has(key(l)));
 if(!added.length)return false;
 return added.every(l=>{
  const m=master.filter(r=>r.instrumentId===l.instrumentId||r.symbol===l.symbol);
  return m.length===1&&m[0].instrumentId===l.instrumentId&&m[0].symbol===l.symbol&&m[0].issuerId===cid&&cid==='iss_cik_'+m[0].cik
   &&ADMITTED.has(m[0].productEligibility)
   &&admissions.some(a=>a.ticker===l.symbol&&a.to===m[0].productEligibility);
 });
}
export function universeChanges(directory,previous,{masterRows,successions,admissions}={}){
 const m=read(join(directory,'manifest.json')),prior=read(join(previous,'index.json'));
 const oldPaths={};
 // An initial universe release compares every preserved existing cohort issuer.
 const oldManifestPath=join(previous,'manifest.json');
 let oldManifest;try{oldManifest=read(oldManifestPath);}catch{throw Error('PREVIOUS_VERIFIED_MANIFEST_REQUIRED');}
 for(const path of Object.keys(oldManifest.assets))if(path!=='index.json'&&!path.includes('/lookup/'))oldPaths[path.split('/').at(-1).replace(/\.json$/,'')]=path;
 const counts={profiles:0,news:0,financials:0},oldCounts={profiles:0,news:0,financials:0},changed=[],removed=[],remapped=[],remappedDetail=[],approvedPrunes=[],approvedSuccessions=[],approvedAdditions=[];
 for(const [cid,path] of Object.entries(oldPaths)){
  const p=read(join(previous,path));oldCounts.profiles+=Boolean(p.companyProfile);oldCounts.news+=p.news.length;oldCounts.financials+=p.latestFinancials.state==='AVAILABLE';
  const current=m.eligibility[cid];if(!current){removed.push(cid);continue;}
  const q=read(join(directory,`snapshots/${m.generation}/${cid}.json`));
  const identities=v=>v.listings.map(l=>[l.symbol,l.instrumentId]).sort();
  if(JSON.stringify(identities(p))!==JSON.stringify(identities(q))){
   masterRows??=masterInstruments();successions??=loadSuccessions();admissions??=loadAdmissions({since:oldManifest.generatedAt??null});
   if(approvedNonEquityPrune(cid,p.listings,q.listings,masterRows))approvedPrunes.push({issuer:cid,removedListings:p.listings.length-q.listings.length});
   else if(approvedSuccession(cid,p.listings,q.listings,masterRows,successions))approvedSuccessions.push({issuer:cid,removedListings:p.listings.map(l=>l.symbol).filter(x=>!q.listings.some(n=>n.symbol===x)),addedListings:q.listings.map(l=>l.symbol).filter(x=>!p.listings.some(n=>n.symbol===x))});
   else if(approvedAddition(cid,p.listings,q.listings,masterRows,admissions))approvedAdditions.push({issuer:cid,addedListings:q.listings.map(l=>l.symbol).filter(x=>!p.listings.some(n=>n.symbol===x))});
   else{remapped.push(cid);remappedDetail.push({issuer:cid,before:p.listings.map(l=>l.symbol).sort(),after:q.listings.map(l=>l.symbol).sort()});}
  }
  if(p.latestFinancials.state==='AVAILABLE'&&q.latestFinancials.state==='AVAILABLE'&&(q.latestFinancials.reportingPeriod||'')<(p.latestFinancials.reportingPeriod||''))throw Error('FINANCIAL_PERIOD_REGRESSION');
 }
 if(remapped.length){
  // Nur Diagnose (Steuerung 30.11.2026): Der Code in der Meldung bleibt unveraendert (refresh-run.mjs leitet failureCode aus ihr ab);
  // die betroffenen Emittenten und ihre Notierungen vorher/nachher haengen am Fehler (error.detail) und stehen als Zeile IDENTITY_REMAPPING_DETAIL im Job-Log.
  const error=Error('UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING');error.detail={remappedIssuers:remapped.length,issuers:remappedDetail.slice(0,20)};
  // refresh-run.mjs (Quittungsdatei, unveraendert) uebernimmt nur den Code: die Details gehen deshalb als eine Zeile ins Job-Log.
  console.error('IDENTITY_REMAPPING_DETAIL '+JSON.stringify(error.detail));throw error;
 }
 for(const cid of Object.keys(m.eligibility)){
  const p=read(join(directory,`snapshots/${m.generation}/${cid}.json`));counts.profiles+=Boolean(p.companyProfile);counts.news+=p.news.length;counts.financials+=p.latestFinancials.state==='AVAILABLE';
  if(!oldPaths[cid])changed.push(cid);else{const q=read(join(previous,oldPaths[cid]));delete p.generatedAt;delete q.generatedAt;if(digest(p)!==digest(q))changed.push(cid);}
 }
 if(removed.length>Math.max(10,Math.floor(Object.keys(oldPaths).length*0.02)))throw Error('ELIGIBLE_ISSUER_COLLAPSE_REFUSED');
 for(const key of Object.keys(counts))if(oldCounts[key]-counts[key]>Math.max(key==='news'?100:5,oldCounts[key]*0.1))throw Error('MODULE_COVERAGE_COLLAPSE_REFUSED');
 return {status:'PASS',...counts,newsIssuers:Object.keys(m.eligibility).filter(cid=>read(join(directory,`snapshots/${m.generation}/${cid}.json`)).news.length>0).length,
  changedIssuers:changed,removedIssuers:removed,identityRemappings:remapped.length,
  approvedNonEquityPrunes:approvedPrunes,approvedSuccessions,approvedAdditions,previousGeneration:prior.generation};
}
