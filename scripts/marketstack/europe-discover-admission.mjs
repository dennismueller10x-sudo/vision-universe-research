/** Admission of new securities into the published Europe Discover projection
 * (owner decision 19.12.2026: every DAX, MDAX, SDAX and TecDAX member belongs
 * to the Europe Discover universe; the universe may grow beyond the reviewed
 * 449 towards all German equities).
 *
 * Producer: scripts/marketstack/europe-discover-publication.mjs admission
 * (workflow europe-discover-refresh.yml, mode admission). No hand edits.
 *
 * Inputs
 *   - the hash-bound published baseline (europe-discover-refresh.mjs#loadBaseline),
 *   - providers/marketstack/europe-index-members.json: index membership per
 *     ISIN, the official Xetra instrument line (mnemonic, cash share, EUR) and
 *     the GLEIF issuer record (scripts/marketstack/europe-index-members.mjs),
 *   - authenticated Marketstack /eod history of the Xetra listing (one bounded
 *     paginated request per candidate, from 1990 to the run date). Provider
 *     RAW stays in a private directory outside the repository; only hashes
 *     reach the public provenance.
 *
 * Identity rule (documented, europe-discover-identity-2.0.0 unchanged):
 *   - issuer: GLEIF record bound to the ISIN (GLEIF/ANNA mapping) or, where
 *     GLEIF does not map the ISIN, a named LEI reviewed against the Xetra
 *     instrument name (leiReview); issuer country = GLEIF jurisdiction;
 *   - cash share: the active CS line of the official Xetra instrument list
 *     (same source kind as the reviewed 449: OFFICIAL_CASH_SHARE_REFERENCE);
 *   - local listing: a member of a German index listed on Xetra counts as a
 *     plausible local listing, whatever the issuer country (LU, NL, AT, BG);
 *   - provider: every /eod row is the exact symbol on MIC XETR (audit adapter)
 *     with asset type Stock where reported and price currency EUR.
 * Chart rule: the unchanged Close evaluator (europe-discover-chart-quality.mjs)
 * over the full provider history; an unexplained break is never joined: only
 * the suffix after the last critical date is published (as
 * europe-discover-history.mjs did for the reviewed 449). Display windows come
 * from the same functions the daily refresh uses (displayWindow), so the next
 * refresh reproduces them bit for bit.
 * Publication: a new security is appended only if it passes the unchanged
 * admission gate on its own; otherwise its ISIN is recorded with the reason
 * (manifest.admission.rejected) and nothing is published for it. Existing
 * securities keep prices, proofs and blocked entries; the per-stock isolation
 * is rebuilt for the larger universe (5 % rule as a ratio).
 *
 * European index members (owner decision 20.12.2026: the large German and
 * European indexes must be filled; Marketstack stays the price source):
 *   - input providers/marketstack/europe-blue-chip-members.json
 *     (scripts/marketstack/europe-blue-chip-members.mjs): index membership per
 *     ISIN, one home-venue listing (Marketstack symbol, MIC, quote currency;
 *     London in pence, currency GBX) and the GLEIF issuer;
 *   - the binding of the provider symbol is checked again in this run
 *     (/tickers/{symbol}, one credit): same MIC and the ISIN (or, for a
 *     provider without ISIN or with the pre-consolidation ISIN, the same
 *     provider ISIN and name as reviewed in the membership file);
 *   - history from 2010 (like the reviewed 449), quote basis
 *     PROVIDER_EXPLICIT_QUOTE_CURRENCY (price_currency of every /eod row);
 *   - a new MIC gets its exact rule calendar in calendar.json; entries of
 *     MICs already published stay byte-identical.
 * Symbol migration: a published security whose provider symbol the refresh
 * pre-excludes after HTTP 422 (Paris, October 2026: AC.PA, MC.PA, ...) moves
 * to the venue-qualified symbol (MC.XPAR) when /tickers reports the same ISIN
 * and MIC; identity, ticker, logo and index tags stay. Append only (run
 * 50631193370 rebuilt the history from 2010 under the new symbol, replaced the
 * verified closes and failed the continuity gate): every published point,
 * segment and display boundary stays byte-identical; the request covers the
 * last MIGRATION_APPEND.overlapSessions published sessions to the run date; the
 * own closes on those overlap days must match the new symbol within
 * MIGRATION_APPEND.closeTolerance, otherwise the migration is rejected with
 * its reason and nothing of it is written; newer sessions are appended by the
 * daily refresh's own merge (mergeRefresh). Before any request the whole run
 * is rehearsed offline (simulated provider answering the published closes):
 * a migration that would not pass the continuity gate stops the run without
 * a credit. After the migration the daily refresh requests the new symbol. */
import {readFile,writeFile,mkdir,cp,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {evaluateCloseChart} from './europe-discover-chart-quality.mjs';
import {loadBaseline,collect,micCalendar,displayWindow,publicWindow,usageLedger,mergeRefresh,QUOTA_POLICY,REFRESH_LIMITS,CALENDAR_SOURCE_SHA256,TIME_BUDGET_REASON,isFiscalCloseSource} from './europe-discover-refresh.mjs';
import {MEMBERS_PATH,INDEXES,SCOPES,germanIssuer} from './europe-index-members.mjs';
import {BLUE_CHIP_PATH,EUROPE_SCOPE,EUROPE_VENUES,EUROPE_INDEXES,namesAgree,acronymAgrees,REVIEWED_NAMES} from './europe-blue-chip-members.mjs';
import {estimateEuropeBatch,createEuropeBudget} from './europe-credits.mjs';
import {privateRoot} from './europe-ingestion.mjs';
const require=createRequire(import.meta.url);
const {createAuditAdapter}=require('../../providers/marketstack/audit-adapter.js'),Calendar=require('../../core/europe-exchange-calendar.js');
const Sessions=require('../../core/europe-session-proof.js'),Admission=require('../../core/europe-discover-eligibility.js'),Home=require('../../core/discover-universe.js'),Isolation=require('../../core/europe-publication-isolation.js'),Identity=require('../../core/identity.js'),CompanyMaster=require('../../quant/engines/company-master.js'),Ranges=require('../../core/chart-history.js');
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const DAY=86400000,shift=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10),yearBefore=d=>(+d.slice(0,4)-1)+d.slice(4);
export const ADMISSION_POLICY=Object.freeze({version:'europe-discover-admission-1',mic:'XETR',currency:'EUR',historyFrom:'1990-01-01',maxPagesPerListing:12,defaultMaxCredits:400,hardCap:1000,
 localListingRule:'GERMAN_INDEX_MEMBER_LISTED_ON_XETRA',localListingRules:{INDEX:'GERMAN_INDEX_MEMBER_LISTED_ON_XETRA',GERMAN_XETRA_EQUITY:'GERMAN_ISSUER_LISTED_ON_XETRA',[EUROPE_SCOPE]:'EUROPEAN_INDEX_MEMBER_ON_HOME_VENUE'},
 // European index members and symbol migrations: history from 2010 (as the
 // reviewed 449), at most 6 pages of 1000 rows; provider bindings accepted
 // from the membership file, each checked again in the run (/tickers).
 europe:{historyFrom:'2010-01-01',maxPagesPerListing:6,bindings:['PROVIDER_ISIN_MATCH','PROVIDER_NO_ISIN_NAME_MATCH','PROVIDER_PREVIOUS_ISIN_NAME_MATCH'],bindingCheck:'PROVIDER_TICKER_METADATA_IN_RUN'},
 symbolMigration:{reasonCode:'PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422',pattern:'BASE.MIC',basis:'PROVIDER_TICKER_ISIN_AND_MIC_MATCH'},providerAssetTypes:['STOCK','EQUITY','COMMON STOCK'],
 // Broad scope (German equities outside the indexes, 19.12.2026): the last 20
 // completed XETR sessions must carry a close on at least 90 % of them with no
 // gap over 2 sessions, so that a thinly traded share cannot turn stale
 // (session lag > 3) in the daily refresh and count against the 5 % isolation
 // limit of the whole publication. (First run 19.12.2026 used 63 sessions/5 %:
 // that window caught an older provider gap of 12 sessions shared by liquid
 // shares such as Nagarro, which says nothing about current trading.)
 continuity:{scopes:['GERMAN_XETRA_EQUITY'],sessions:20,maxMissingShare:0.1,maxGapSessions:2},
 // Alternative provider symbols for a candidate answered with HTTP 422
 // no_valid_symbols_provided: one /tickerslist search on XETR, at most three
 // symbols checked with /tickers/{symbol}; a symbol is used only if the provider
 // reports exactly the candidate's ISIN.
 alternatives:{maxSymbols:3,providerErrorType:'no_valid_symbols_provided'}});
/** Narrow, documented exceptions to the provider asset type (Marketstack
 * labels some operating companies as ETF). Keyed by ISIN; valid only for a
 * German index member whose official Xetra line is a cash share (CS, not
 * ETF/ETN/ETC) and whose issuer GLEIF records as a general entity (not FUND). */
export const ASSET_TYPE_EXCEPTIONS=Object.freeze({
 DE000A3H2333:Object.freeze({name:'Hamborner REIT AG',providerAssetType:'ETF',basis:'OPERATING_REIT_XETRA_CASH_SHARE_GLEIF_GENERAL_ENTITY',decidedAt:'2026-12-19'})});
export function assetTypeException(member,types,exceptions=ASSET_TYPE_EXCEPTIONS){
 const x=exceptions[member?.isin];
 if(!x||!(member.indexes||[]).length||member.xetra?.instrumentType!=='CS'||member.issuer?.category!=='GENERAL')return null;
 return types.length&&types.every(t=>t===x.providerAssetType||ADMISSION_POLICY.providerAssetTypes.includes(t))?x:null;
}
const scopeOf=m=>m.scope??SCOPES.INDEX;
const EUROPE_INDEX_IDS=Object.keys(EUROPE_INDEXES);
/** Venue of a candidate: Xetra for the German members, the home venue of a
 * European member (or of the migrated security). */
export function venueOf(candidate){
 const mic=candidate.mic??'XETR';
 if(scopeOf(candidate.member)!==EUROPE_SCOPE&&!candidate.migration)return {mic:'XETR',currency:ADMISSION_POLICY.currency,country:'DE',historyFrom:ADMISSION_POLICY.historyFrom,maxPages:ADMISSION_POLICY.maxPagesPerListing,europe:false};
 const v=EUROPE_VENUES[mic];if(!v)throw Error('UNKNOWN_EUROPE_VENUE:'+mic);
 return {mic,currency:v.currency,country:v.country,...(v.quoteUnitScale?{quoteUnitScale:v.quoteUnitScale}:{}),historyFrom:ADMISSION_POLICY.europe.historyFrom,maxPages:ADMISSION_POLICY.europe.maxPagesPerListing,europe:true};
}
const proofKeys='version listingKey securityId companyId listingId isin mic providerSymbol pointsSha256 chartStatus status reasonCodes firstDate lastDate observationCount spanDays currency quoteUnit priceBasis sessionLag freshness evaluatedAt calendarSource calendarSourceSha256 calendarProof sourceInputSha256 immutableExclusionsSha256 criticalIssues annotations quoteBasis'.split(' ');
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
const LONG=['3Y','5Y','10Y'];
export const FISCAL_RIGHTS_REF='core/rights/fiscal-display.json';

/** Display name: the GLEIF legal name in Latin script, else the index name. */
export function displayName(member){const n=member.issuer?.legalName;return typeof n==='string'&&/^[\p{Script=Latin}\p{N}\p{P}\p{Zs}&+]+$/u.test(n)?n:member.name;}

/** Listing coordinates of a member (identity only via core/identity.js). */
export function coordinates(member,providerSymbol=null){
 const eu=scopeOf(member)===EUROPE_SCOPE,mic=eu?member.listing.mic:'XETR',symbol=providerSymbol??(eu?member.listing.providerSymbol:member.xetra.mnemonic+'.DE'),canonicalTicker=symbol+'.'+mic;
 return {symbol,mic,canonicalTicker,securityId:Identity.securityIdForTicker(canonicalTicker),listingId:'marketstack:'+mic+':'+symbol,companyId:'LEI:'+member.issuer.lei,instrumentId:CompanyMaster.mintInstrumentId({provider:'marketstack',exchange:mic,symbol})};
}

/** Members not yet published, with the reason for every member that cannot be
 * requested at all (no Xetra cash-share line, no issuer, collision). */
/** Candidates the previous admission run requested and the provider rejected
 * with HTTP 422 (same provider symbol): not requested again unless named
 * explicitly through `isins` (a run without ISIN list would otherwise spend
 * one /eod request and one ticker search per rejected symbol every time). */
export function knownInvalidCandidates(manifest){
 const r=manifest?.admission,out=new Map();if(!Array.isArray(r?.rejected))return out;
 for(const x of r.rejected)if(typeof x?.reason==='string'&&x.reason.includes(ADMISSION_POLICY.alternatives.providerErrorType)&&x.providerSymbol)out.set(x.isin,{...x,lastProbedAt:x.lastProbedAt??r.evaluatedAt});
 return out;
}

/** Members of the European indexes (blue-chip file) not yet published. */
export function europeCandidates(blue,catalog,{want=null,knownInvalid=null,taken=new Set()}={}){
 if(blue?.schema!=='vu-europe-blue-chip-members-1'||!Array.isArray(blue.members))throw Error('RESOLVED_EUROPE_MEMBERS_REQUIRED');
 const published=new Set(catalog.securities.map(s=>s.isin)),ids=new Set(catalog.securities.map(s=>s.securityId)),candidates=[],skipped=[];
 for(const m of [...blue.members].sort((a,b)=>a.isin<b.isin?-1:a.isin>b.isin?1:0)){
  if(published.has(m.isin)||taken.has(m.isin)||want&&!want.has(m.isin))continue;
  const reject=reason=>skipped.push({isin:m.isin,name:m.name,indexes:m.indexes,scope:EUROPE_SCOPE,...(m.listing?.providerSymbol?{providerSymbol:m.listing.providerSymbol}:{}),reason});
  if(m.scope!==EUROPE_SCOPE){reject('UNKNOWN_MEMBER_SCOPE');continue;}
  if(m.resolution!=='RESOLVED'||!m.listing||!m.issuer?.lei){reject(m.resolution||'UNRESOLVED_MEMBER');continue;}
  if(m.listing.mic==='XETR'){reject('GERMAN_LINE_ADMITTED_FROM_INDEX_MEMBERS');continue;}
  const v=EUROPE_VENUES[m.listing.mic];
  if(!v||v.currency!==m.listing.currency){reject('VENUE_OR_CURRENCY_UNRESOLVED');continue;}
  if(!ADMISSION_POLICY.europe.bindings.includes(m.listing.binding)){reject('PROVIDER_BINDING_NOT_ACCEPTED');continue;}
  if(!Admission.COUNTRIES.includes(m.issuer.country)){reject('ISSUER_DOMICILE_OUTSIDE_EUROPE:'+m.issuer.country);continue;}
  const c=coordinates(m);
  if(ids.has(c.securityId)){reject('SECURITY_ID_COLLISION:'+c.securityId);continue;}
  const known=knownInvalid?.get(m.isin);
  if(known&&known.providerSymbol===c.symbol){skipped.push({...known,notRequested:true});continue;}
  candidates.push({member:m,...c});
 }
 return {candidates,skipped};
}

/** replaceFiscal (second price path, 20.12.2026): a published security whose
 * series comes from Fiscal.ai (isFiscalCloseSource) is a candidate again, so
 * that the Marketstack re-check of every run can switch it back to the primary
 * provider; it keeps its securityId (same Xetra coordinates). */
export function admissionCandidates(members,catalog,{isins=null,limit=null,knownInvalid=null,blue=null,replaceFiscal=false}={}){
 if(!['vu-europe-index-members-1','vu-europe-index-members-2'].includes(members?.schema)||!Array.isArray(members.members)||!members.xetraReference||!/^[a-f0-9]{64}$/.test(members.xetraReference.sha256||''))throw Error('RESOLVED_INDEX_MEMBERS_REQUIRED');
 const fiscal=new Set(replaceFiscal?catalog.securities.filter(isFiscalCloseSource).map(s=>s.securityId):[]);
 const published=new Set(catalog.securities.filter(s=>!fiscal.has(s.securityId)).map(s=>s.isin)),ids=new Set(catalog.securities.filter(s=>!fiscal.has(s.securityId)).map(s=>s.securityId)),want=isins?new Set(isins):null,candidates=[],skipped=[];
 // Index members first, then the other German equities (each by ISIN).
 const ordered=[...members.members].sort((a,b)=>(scopeOf(a)===SCOPES.INDEX?0:1)-(scopeOf(b)===SCOPES.INDEX?0:1)||(a.isin<b.isin?-1:a.isin>b.isin?1:0));
 for(const m of ordered){
  if(published.has(m.isin)||want&&!want.has(m.isin))continue;
  const reject=reason=>skipped.push({isin:m.isin,name:m.name,indexes:m.indexes,reason});
  if(m.resolution!=='RESOLVED'||!m.xetra||!m.issuer){reject(m.resolution||'UNRESOLVED_MEMBER');continue;}
  if(m.xetra.instrumentType!=='CS'||m.xetra.status!=='Active'||!/^[A-Z0-9]{2,6}$/.test(m.xetra.mnemonic||'')){reject('NO_ACTIVE_XETRA_CASH_SHARE_LINE');continue;}
  if(m.xetra.settlementCurrency!==ADMISSION_POLICY.currency){reject('XETRA_SETTLEMENT_CURRENCY_NOT_EUR');continue;}
  if(!ADMISSION_POLICY.localListingRules[scopeOf(m)]){reject('UNKNOWN_MEMBER_SCOPE');continue;}
  if(scopeOf(m)===SCOPES.GERMAN&&!germanIssuer(m.issuer)){reject('ISSUER_NOT_GERMAN_PER_GLEIF');continue;}
  const c=coordinates(m);
  if(ids.has(c.securityId)){reject('SECURITY_ID_COLLISION:'+c.securityId);continue;}
  const known=knownInvalid?.get(m.isin);
  // A Fiscal-sourced title is re-checked at Marketstack on every run (owner 20.12.2026), whatever the last answer was.
  if(known&&known.providerSymbol===c.symbol&&!fiscal.has(c.securityId)){skipped.push({...known,notRequested:true});continue;}
  candidates.push({member:m,...c,...(fiscal.has(c.securityId)?{replacesFiscal:true}:{})});
 }
 // Order: German index members, European index members, other German equities.
 if(blue){const eu=europeCandidates(blue,catalog,{want,knownInvalid,taken:new Set(candidates.map(c=>c.member.isin))});skipped.push(...eu.skipped);
  const rank=c=>scopeOf(c.member)===SCOPES.INDEX?0:scopeOf(c.member)===EUROPE_SCOPE?1:2;
  candidates.push(...eu.candidates);candidates.sort((a,b)=>rank(a)-rank(b));}
 return {candidates:limit?candidates.slice(0,limit):candidates,deferred:limit?candidates.slice(limit).map(c=>c.member.isin):[],skipped};
}

/** Published securities the refresh pre-excludes after HTTP 422 on a European
 * venue: one candidate each under the venue-qualified symbol (BASE.MIC). */
export function migrationCandidates(manifest,catalog,{want=null}={}){
 const pre=(manifest?.refresh?.preExcluded||[]).filter(x=>x.reasonCode===ADMISSION_POLICY.symbolMigration.reasonCode),by=new Map(catalog.securities.map(s=>[s.securityId,s])),out=[];
 for(const x of pre){const s=by.get(x.securityId),l=s?.listings?.[0];
  if(!s||!l||l.providerSymbol!==x.providerSymbol||l.mic==='XETR'||!EUROPE_VENUES[l.mic]||want&&!want.has(s.isin))continue;
  const base=l.providerSymbol.replace(/\.[A-Z]{1,2}$/,'');if(!base||base===l.providerSymbol)continue;
  const p=l.identityAdmission,issuerRef=(p.evidenceRefs||[]).find(e=>e.kind==='OFFICIAL_LEGAL_ISSUER');
  out.push({migration:{from:l.providerSymbol,to:base+'.'+l.mic,securityId:s.securityId},existing:s,
   member:{isin:s.isin,name:s.name,indexes:(s.indexes||[]).map(i=>typeof i==='string'?i:i.index),scope:EUROPE_SCOPE,issuer:{lei:s.companyId.replace(/^LEI:/,''),country:p.issuerCountry,basis:p.issuerBindingBasis??'PUBLISHED_IDENTITY_ADMISSION',recordSha256:issuerRef?.sha256}},
   symbol:base+'.'+l.mic,mic:l.mic,canonicalTicker:s.canonicalTicker,securityId:s.securityId,listingId:l.listingId,companyId:s.companyId,instrumentId:s.instrumentId});
 }
 return out;
}

/** Append-only symbol migration (21.12.2026, after run 50631193370). */
export const MIGRATION_APPEND=Object.freeze({overlapSessions:5,minOverlapSessions:3,closeTolerance:0.0005,pages:REFRESH_LIMITS.maxPagesPerListing,kind:'APPEND_ONLY_AFTER_LAST_PUBLISHED_SESSION'});
// Die Probe ruft keinen Anbieter: der Schluessel ist nur ein Platzhalter fuer den Adapter.
const REHEARSAL_KEY=['rehearsal','no','provider'].join('-');
/** Own (not gap-filled) published closes of the overlap window and the request start. */
export function migrationWindow(long){
 const fill=new Set(long.provenance?.fill?.dates||[]),own=long.points.filter(p=>!fill.has(p[0])),overlap=own.slice(-MIGRATION_APPEND.overlapSessions);
 return {from:overlap[0][0],lastDate:long.points.at(-1)[0],overlap};
}
/** Overlap check (pure): the new symbol must report the own published close of
 * every overlap day (the last published day included) within the tolerance. */
export function overlapVerdict(overlap,observations,tol=MIGRATION_APPEND.closeTolerance){
 const by=new Map();for(const o of observations){const d=o.normalized?.tradingDate,c=Number(o.raw?.close);if(!d||!(c>0))continue;if(!by.has(d))by.set(d,new Set());by.get(d).add(c);}
 let matched=0,mismatched=0,missing=0,ambiguous=0,maxRelDiff=0;
 for(const [d,c] of overlap){const v=by.get(d);if(!v){missing++;continue;}if(v.size!==1){ambiguous++;continue;}const r=Math.abs([...v][0]/c-1);maxRelDiff=Math.max(maxRelDiff,r);if(r<=tol)matched++;else mismatched++;}
 const lastOk=by.get(overlap.at(-1)[0])?.size===1&&Math.abs([...by.get(overlap.at(-1)[0])][0]/overlap.at(-1)[1]-1)<=tol;
 const stats={days:overlap.length,matched,mismatched,missing,ambiguous,maxRelDiff:+maxRelDiff.toFixed(6),tolerance:tol};
 if(mismatched||ambiguous)return {ok:false,reason:'MIGRATION_OVERLAP_CLOSE_MISMATCH',overlap:stats};
 if(!lastOk)return {ok:false,reason:'MIGRATION_OVERLAP_LAST_PUBLISHED_DAY_MISSING',overlap:stats};
 if(matched<Math.min(MIGRATION_APPEND.minOverlapSessions,overlap.length))return {ok:false,reason:'MIGRATION_OVERLAP_TOO_SHORT',overlap:stats};
 return {ok:true,overlap:stats};
}
const rank={CHART_BLOCKED:0,CHART_LIMITED:1,CHART_READY:2},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
/** The continuity gate (discover/tests/europe-continuity-rematerialization.test.mjs)
 * for one migrated security (pure): published points and segments are an
 * unchanged prefix, only newer sessions follow, old display boundaries stay
 * and the long display quality never improves. Returns null or the reason. */
export function migrationContinuity(before,after){
 const n=before.long.points.length,last=before.long.points.at(-1)[0];
 if(!same(after.long.points.slice(0,n),before.long.points)||!after.long.points.slice(n).every(p=>p[0]>last))return 'PUBLISHED_POINTS_CHANGED';
 const k=before.long.segments.length,a=after.long.segments;
 if(!same(a.slice(0,k-1),before.long.segments.slice(0,k-1))||!same(a[k-1]?.slice(0,before.long.segments[k-1].length),before.long.segments[k-1])||!a.slice(k).every(g=>g[0][0]>last))return 'PUBLISHED_SEGMENTS_CHANGED';
 for(const [range,old] of Object.entries(before.display)){if(range==='1Y')continue;const w=after.display[range];
  if(!w||w.safeHistoryStart!==old.safeHistoryStart||w.truncated!==old.truncated||!same(w.segmentStartDates.slice(0,old.segmentStartDates.length),old.segmentStartDates)||!w.segmentStartDates.slice(old.segmentStartDates.length).every(d=>d>last))return 'DISPLAY_BOUNDARIES_CHANGED:'+range;
  if(rank[w.chartStatus]>rank[old.chartStatus])return 'DISPLAY_QUALITY_IMPROVED:'+range;}
 return null;
}
/** Builds the symbol migrations as appends to the published history (pure).
 * items: [{candidate,result}]; returns one built entry of mergeAdmission or
 * {rejected} per item, in order. */
export function appendMigrations({items,baseline,now}){
 const out=new Array(items.length),ready=[];
 items.forEach(({candidate,result},i)=>{
  const id=candidate.securityId,existing=candidate.existing,m=candidate.member,symbol=candidate.symbol,mic=candidate.mic;
  const reject=(reason,extra={})=>{out[i]={rejected:{isin:m.isin,name:m.name,securityId:id,providerSymbol:symbol,indexes:m.indexes,scope:'SYMBOL_MIGRATION',reason,migration:candidate.migration,...extra}};};
  if(!result?.ok)return reject('PROVIDER_REQUEST_FAILED:'+(result?.reason||'MISSING'));
  if(!result.complete)return reject('PROVIDER_PAGINATION_INCOMPLETE');
  const obs=result.observations,l0=existing.listings[0];if(!obs.length)return reject('PROVIDER_NO_HISTORY');
  const types=[...new Set(obs.map(o=>o.raw.asset_type).filter(Boolean).map(t=>String(t).toUpperCase()))];
  if(types.some(t=>!ADMISSION_POLICY.providerAssetTypes.includes(t)))return reject('PROVIDER_ASSET_TYPE_NOT_STOCK',{assetTypes:types});
  const currencies=[...new Set(obs.map(o=>o.raw.price_currency??o.raw.currency).filter(Boolean).map(c=>String(c).toUpperCase()))];
  if(!currencies.length)return reject('PROVIDER_CURRENCY_NOT_REPORTED');
  if(currencies.some(c=>c!==l0.currency))return reject('PROVIDER_CURRENCY_NOT_'+l0.currency,{currencies});
  const long=baseline.long.get(id),win=migrationWindow(long),v=overlapVerdict(win.overlap,obs);
  if(!v.ok)return reject(v.reason,{overlap:v.overlap});
  const rawHashes=[...new Set(result.responses.map(r=>r.sha256))].sort();
  const providerMeta={symbol,mic,names:[...new Set(obs.map(o=>o.raw.name).filter(Boolean))].sort(),assetTypes:types,currencies,rawResponseSha256:rawHashes,...(candidate.bindingCheck?{bindingCheck:candidate.bindingCheck}:{}),migration:candidate.migration,append:{from:win.from,previousLastDate:win.lastDate,overlap:v.overlap}};
  // The published security under the new provider symbol (prices, history proofs and display boundaries unchanged).
  const s=structuredClone(existing),l=s.listings[0];
  l.providerSymbol=symbol;l.aliases=[...new Set([...(l.aliases||[]),symbol])];s.aliases=[...new Set([...(s.aliases||[]),symbol])];
  const rebind=p=>{if(!p)return;p.providerSymbol=symbol;if(p.quoteBasis){p.quoteBasis={...p.quoteBasis,providerSymbol:symbol};if(p.quoteBasis.kind==='PROVIDER_EXPLICIT_QUOTE_CURRENCY')p.quoteBasis.providerCurrencyObservationSha256=hash({symbol,mic,currencies,rawResponseSha256:rawHashes});}};
  rebind(l.discoverChart);Object.values(l.discoverChart.ranges||{}).forEach(rebind);
  const ia=l.identityAdmission;ia.providerSymbol=symbol;ia.evidenceRefs=[{kind:'AUTHENTICATED_PROVIDER_METADATA',sha256:hash(providerMeta),verified:true},...ia.evidenceRefs.filter(e=>e.kind!=='AUTHENTICATED_PROVIDER_METADATA')];
  ia.symbolMigration={from:candidate.migration.from,to:symbol,basis:ADMISSION_POLICY.symbolMigration.basis,kind:MIGRATION_APPEND.kind,previousLastDate:win.lastDate,migratedAt:now};
  // Overlap rows are checked above with the tolerance; only newer sessions go to the refresh merge.
  ready.push({i,candidate,security:s,win,v,result:{...result,observations:obs.filter(o=>o.normalized.tradingDate>win.lastDate)},reject});
 });
 if(!ready.length)return out;
 // Newer sessions: the daily refresh's own append-only merge over the whole
 // publication (its gates need the full universe); only the migrated
 // securities are taken from it, every other security stays as published.
 const swap=new Map(ready.map(r=>[r.candidate.securityId,r.security]));
 let merged;try{merged=mergeRefresh({baseline:{...baseline,catalog:{...baseline.catalog,securities:baseline.catalog.securities.map(s=>swap.get(s.securityId)??s)}},results:new Map(ready.map(r=>[r.candidate.securityId,r.result])),now,runSummary:{preExcluded:[],delisted:[]}});}
 catch(e){for(const r of ready)r.reject('MIGRATION_APPEND_FAILED:'+e.message);return out;}
 const rows=new Map(merged.rows.map(r=>[r.before.securityId,r])),secs=new Map(merged.catalog.securities.map(s=>[s.securityId,s]));
 for(const r of ready){const c=r.candidate,id=c.securityId,m=c.member,row=rows.get(id),l0=c.existing.listings[0];
  if(row?.after.status!=='REFRESHED'){r.reject('MIGRATION_APPEND_HELD:'+(row?.after.reason||'UNKNOWN'),{overlap:r.v.overlap});continue;}
  const sec=structuredClone(secs.get(id)),ml=sec.listings[0];delete ml.discoverPublication;
  // Proofs bind the published calendar entry of the MIC (admitPublication checks that the current rules reproduce it).
  const cs=c.calendarSha256??CALENDAR_SOURCE_SHA256,bindCal=p=>{p.calendarSourceSha256=cs;if(p.calendarMigration)p.calendarMigration={...p.calendarMigration,sourceSha256:cs};};
  bindCal(ml.discoverChart);Object.values(ml.discoverChart.ranges).forEach(bindCal);Object.values(ml.discoverDisplay.ranges).forEach(w=>{w.calendarSha256=cs;});
  const next=merged.files.long.get(id),why=migrationContinuity({long:baseline.long.get(id),display:l0.discoverDisplay.ranges},{long:next,display:ml.discoverDisplay.ranges});
  if(why){r.reject('MIGRATION_CONTINUITY_GATE:'+why,{overlap:r.v.overlap});continue;}
  out[r.i]={security:sec,series:merged.files.series.get(id),long:next,ranges:Object.keys(baseline.manifest.history[id]),migration:c.migration,
   summary:{securityId:id,isin:m.isin,providerSymbol:c.symbol,mic:c.mic,currency:l0.currency,indexes:m.indexes,scope:'SYMBOL_MIGRATION',migratedFrom:c.migration.from,kind:MIGRATION_APPEND.kind,requestedFrom:r.win.from,previousLastDate:r.win.lastDate,lastDate:ml.discoverChart.lastDate,appended:row.after.appended,overlap:r.v.overlap}};}
 return out;
}
/** Offline rehearsal transport: answers /tickers with the candidate's ISIN and
 * MIC and /eod with the published own closes, then the last close repeated on
 * every completed session (in memory only; never written, never published). */
export function rehearsalTransport({baseline,candidates,now}){
 const by=new Map(candidates.map(c=>[c.symbol,c]));
 return async url=>{const u=new URL(url),h={get:()=>null};
  if(/\/tickers\//.test(u.pathname)){const c=by.get(decodeURIComponent(u.pathname.split('/').pop()));
   return c?{status:200,headers:h,text:async()=>JSON.stringify({name:c.member.name,symbol:c.symbol,isin:c.member.isin,stock_exchange:{mic:c.mic}})}:{status:404,headers:h,text:async()=>JSON.stringify({error:{code:'not_found'}})};}
  const c=by.get(u.searchParams.get('symbols')),from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to');
  if(!c)return {status:422,headers:h,text:async()=>JSON.stringify({error:{code:'no_valid_symbols_provided'}})};
  const long=baseline.long.get(c.securityId),fill=new Set(long.provenance?.fill?.dates||[]),own=long.points.filter(p=>!fill.has(p[0])&&p[0]>=from&&p[0]<=to),last=long.points.at(-1);
  const tail=Calendar.sessions(c.mic,shift(last[0],1),to).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>[x.date,last[1]]);
  const row=([d,close])=>({open:close,high:close,low:close,close,volume:0,name:c.member.name,exchange_code:c.mic,asset_type:'Stock',price_currency:c.existing.listings[0].currency.toLowerCase(),symbol:c.symbol,exchange:c.mic,date:d+'T00:00:00+0000'});
  const data=[...own,...tail].map(row).reverse();
  return {status:200,headers:h,text:async()=>JSON.stringify({pagination:{limit:1000,offset:0,count:data.length,total:data.length},data})};};
}

/** Close coverage of the trailing completed XETR sessions (rule calendar; window ADMISSION_POLICY.continuity.sessions). */
export function tradingContinuity(points,mic,now,policy=ADMISSION_POLICY.continuity){
 const today=new Date(now).toISOString().slice(0,10),sessions=Calendar.sessions(mic,shift(today,-200),today).filter(x=>Date.parse(x.close)<=Date.parse(now)).map(x=>x.date).slice(-policy.sessions),have=new Set(points.map(p=>p[0]));
 let missing=0,run=0,maxGap=0;for(const d of sessions){if(have.has(d)){run=0;continue;}missing++;run++;maxGap=Math.max(maxGap,run);}
 const share=sessions.length?missing/sessions.length:1;
 return {ok:sessions.length===policy.sessions&&share<=policy.maxMissingShare&&maxGap<=policy.maxGapSessions,sessions:sessions.length,missing,missingShare:+share.toFixed(4),maxGapSessions:maxGap};
}

/** Builds one security from its authenticated provider history (pure, no I/O).
 * Returns {security, series, long, history} or {rejected}. */
export function buildSecurity({candidate,result,now,calendarTo,xetraSha256,asOf,exceptions=ASSET_TYPE_EXCEPTIONS,europeAsOf=null,indexSourcesSha256=null}){
 const m=candidate.member,{symbol,canonicalTicker,securityId,listingId,companyId,instrumentId}=candidate,venue=venueOf(candidate),mic=venue.mic,currency=venue.currency,existing=candidate.existing??null;
 const reject=(reason,extra={})=>({rejected:{isin:m.isin,name:m.name,securityId,providerSymbol:symbol,indexes:m.indexes,scope:scopeOf(m),reason,...(candidate.alternativeSearch?{alternativeSearch:candidate.alternativeSearch}:{}),...(candidate.migration?{migration:candidate.migration}:{}),...extra}});
 if(!result?.ok)return reject('PROVIDER_REQUEST_FAILED:'+(result?.reason||'MISSING'));
 if(!result.complete)return reject('PROVIDER_PAGINATION_INCOMPLETE');
 const obs=result.observations;if(!obs.length)return reject('PROVIDER_NO_HISTORY');
 const types=[...new Set(obs.map(o=>o.raw.asset_type).filter(Boolean).map(t=>String(t).toUpperCase()))];
 const typeException=types.some(t=>!ADMISSION_POLICY.providerAssetTypes.includes(t))?assetTypeException(m,types,exceptions):null;
 if(types.some(t=>!ADMISSION_POLICY.providerAssetTypes.includes(t))&&!typeException)return reject('PROVIDER_ASSET_TYPE_NOT_STOCK',{assetTypes:types});
 const currencies=[...new Set(obs.map(o=>o.raw.price_currency??o.raw.currency).filter(Boolean).map(c=>String(c).toUpperCase()))];
 if(currencies.some(c=>c!==currency))return reject(venue.europe?'PROVIDER_CURRENCY_NOT_'+currency:'PROVIDER_CURRENCY_NOT_EUR',{currencies});
 if(venue.europe&&!currencies.length)return reject('PROVIDER_CURRENCY_NOT_REPORTED');
 const rawHashes=[...new Set(result.responses.map(r=>r.sha256))].sort();
 // European venues: the provider reports price_currency on every /eod row
 // (contract of the venue table, London in pence = GBX).
 const contract=venue.europe?hash({kind:'MARKETSTACK_EOD_PRICE_CURRENCY',mic,currency,quoteUnit:currency,venue:EUROPE_VENUES[mic]}):null;
 // Second price path (candidate.fiscal, scripts/firecrawl/europe-fiscal-close-source.mjs): Fiscal.ai daily closes of the
 // same Xetra line (companyKey MIC_mnemonic), source-adjusted, close only; marked FISCAL_CLOSE / FISCAL_ADJUSTED_CLOSE.
 const fx=venue.europe?null:candidate.fiscal||null,basis=fx?'FISCAL_ADJUSTED_CLOSE':'RAW_UNADJUSTED';
 const quoteBasis=fx?{kind:'FISCAL_CLOSE',provider:'FISCAL_AI',via:'FIRECRAWL_ALEXANDRIA',companyKey:fx.companyKey,closeOnly:true,mic,providerSymbol:symbol,isin:m.isin,currency,quoteUnit:currency,sourceSha256:xetraSha256,rightsRef:FISCAL_RIGHTS_REF}
  :venue.europe?{kind:'PROVIDER_EXPLICIT_QUOTE_CURRENCY',mic,providerSymbol:symbol,isin:m.isin,currency,quoteUnit:currency,sourceSha256:contract,contractSchemaSha256:contract,providerCurrencyObservationSha256:hash({symbol,mic,currencies,rawResponseSha256:rawHashes})}
  :{kind:'OFFICIAL_LISTING_QUOTE_REFERENCE',mic,providerSymbol:symbol,isin:m.isin,currency,quoteUnit:currency,sourceSha256:xetraSha256};
 const listing={listingKey:listingId,listingId,securityId,companyId,isin:m.isin,mic,providerSymbol:symbol,currency,quoteUnit:currency,quoteBasis};
 const first=obs.map(o=>o.normalized.tradingDate).filter(Boolean).sort()[0];if(!first)return reject('PROVIDER_NO_HISTORY');
 // Proofs bind the published calendar entry of the MIC (admitPublication
 // checks that the rule calendar reproduces it), a new MIC the current rules.
 const cal={...micCalendar(mic,first,calendarTo),...(candidate.calendarSha256?{sourceSha256:candidate.calendarSha256}:{})};
 let evaluated=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[]}),suffixFrom=null;
 // Unexplained breaks are never adjusted or joined: only the suffix after the
 // last critical date can be published (europe-discover-history.mjs rule).
 if(evaluated.criticalIssues.length){const last=evaluated.criticalIssues.map(i=>i.date).filter(Boolean).sort().at(-1);if(last){suffixFrom=shift(last,1);evaluated=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[],displayRange:{from:suffixFrom}});}}
 if(evaluated.chartStatus==='CHART_BLOCKED'||evaluated.criticalIssues.length||evaluated.reasonCodes.length)return reject('CLOSE_CHART_BLOCKED',{reasonCodes:evaluated.reasonCodes,criticalIssues:evaluated.criticalIssues.length,observations:evaluated.observationCount,lastDate:evaluated.lastDate});
 const continuity=ADMISSION_POLICY.continuity.scopes.includes(scopeOf(m))?tradingContinuity(evaluated.points,mic,now):null;
 if(continuity&&!continuity.ok)return reject('THIN_TRADING_CONTINUITY',{continuity});
 const points=evaluated.points,segments=evaluated.segments;
 const p={...pick(evaluated,proofKeys),isin:m.isin,segmentsSha256:hash(segments),sourceEvaluatedAt:now,admission:{kind:fx?'FISCAL_CLOSE_INDEX_MEMBER_ADMISSION':candidate.migration?'AUTHENTICATED_PROVIDER_SYMBOL_MIGRATION':'AUTHENTICATED_INDEX_MEMBER_ADMISSION',version:fx?fx.version:ADMISSION_POLICY.version,historyRequestedFrom:venue.historyFrom,...(suffixFrom?{publishedFrom:suffixFrom,reason:'UNEXPLAINED_CLOSE_DISCONTINUITY_BEFORE'}:{}),rejectedObservations:evaluated.rejectedObservations.length}};
 p.evidenceRef={verified:true,sha256:hash({rawResponseSha256:rawHashes,sourceInputSha256:p.sourceInputSha256,pointsSha256:p.pointsSha256,segmentsSha256:p.segmentsSha256,calendarSha256:cal.sourceSha256,immutableExclusionsSha256:p.immutableExclusionsSha256})};
 // 1Y: the trailing year of the same real observations (refresh rule).
 const cut=yearBefore(p.lastDate),shortPoints=points.filter(x=>x[0]>cut),shortSegments=segments.map(g=>g.filter(x=>x[0]>cut)).filter(g=>g.length);
 if(shortPoints.length<2)return reject('INSUFFICIENT_MEANINGFUL_CLOSE_HISTORY',{observations:shortPoints.length});
 const oneYear=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[],displayRange:{from:shortPoints[0][0]}}),status1Y=oneYear.chartStatus==='CHART_READY'?'CHART_READY':'CHART_LIMITED';
 const shortProof={...p,firstDate:shortPoints[0][0],observationCount:shortPoints.length,spanDays:(Date.parse(p.lastDate)-Date.parse(shortPoints[0][0]))/DAY,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments),chartStatus:status1Y,status:status1Y,
  evidenceRef:{verified:true,sha256:hash({parent:p.evidenceRef.sha256,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments)})}};
 const ranges={MAX:{...p}};for(const k of LONG)if(Ranges.available(points,k))ranges[k]={...p};
 const noQuarantine=hash([]),w1=displayWindow(shortPoints,shortSegments,cal,mic,shortProof,noQuarantine),wMax=displayWindow(points,segments,cal,mic,p,noQuarantine);
 const display={version:'vu-discover-display-policy-2',ranges:{'1Y':publicWindow(w1)}};for(const k of Object.keys(ranges))display.ranges[k]=publicWindow(wMax);
 const providerMeta=fx?{provider:'FISCAL_AI',via:'FIRECRAWL_ALEXANDRIA',companyKey:fx.companyKey,symbol,mic,listing:fx.listing,currencies,rawResponseSha256:rawHashes}:{symbol,mic,names:[...new Set(obs.map(o=>o.raw.name).filter(Boolean))].sort(),assetTypes:types,currencies,rawResponseSha256:rawHashes,...(typeException?{assetTypeException:{isin:m.isin,...typeException}}:{}),...(candidate.alternative?{alternativeSymbol:candidate.alternative}:{}),...(candidate.bindingCheck?{bindingCheck:candidate.bindingCheck}:{}),...(candidate.migration?{migration:candidate.migration}:{})};
 const evidenceRefs=[{kind:'AUTHENTICATED_PROVIDER_METADATA',sha256:hash(providerMeta),verified:true}];
 if(existing)evidenceRefs.push(...existing.listings[0].identityAdmission.evidenceRefs.filter(e=>e.kind!=='AUTHENTICATED_PROVIDER_METADATA'));
 else if(venue.europe)evidenceRefs.push({kind:'INDEX_CONSTITUENT_REFERENCE',sha256:indexSourcesSha256,verified:true},{kind:'OFFICIAL_LEGAL_ISSUER',sha256:m.issuer.recordSha256,verified:true});
 else evidenceRefs.push({kind:'OFFICIAL_CASH_SHARE_REFERENCE',sha256:xetraSha256,verified:true},{kind:'OFFICIAL_LEGAL_ISSUER',sha256:m.issuer.recordSha256,verified:true});
 const identityAdmission={version:'europe-discover-identity-2.0.0',status:'UNIVERSE_IDENTITY_READY',securityId,companyId,listingId,isin:m.isin,securityKey:'ISIN:'+m.isin,mic,providerSymbol:symbol,currency,
  issuerCountry:m.issuer.country,issuerCountryBasis:'GLEIF_ENTITY_JURISDICTION',assetType:'EQUITY',...(fx?{priceSource:'FISCAL_CLOSE',providerBindingBasis:'FISCAL_COMPANY_KEY_EQUALS_OFFICIAL_XETRA_MNEMONIC'}:{}),...(typeException?{assetTypeBasis:typeException.basis}:{}),issuerBinding:existing?existing.listings[0].identityAdmission.issuerBinding:'VERIFIED_LEGAL_ISSUER',issuerBindingBasis:m.issuer.basis,active:true,localListingPlausible:true,localListingBasis:existing?'PUBLISHED_LISTING_PROVIDER_SYMBOL_MIGRATED':ADMISSION_POLICY.localListingRules[scopeOf(m)],duplicateResolved:true,
  evidenceRefs,reasonCodes:[],...(candidate.migration?{symbolMigration:{from:candidate.migration.from,to:symbol,basis:ADMISSION_POLICY.symbolMigration.basis,migratedAt:now}}:{})};
 const name=existing?existing.name:displayName(m),ticker=existing?existing.ticker:symbol;
 const aliases=existing?[...new Set([...existing.listings[0].aliases,symbol])]:[symbol,canonicalTicker];
 const l={listingId,instrumentId,ticker,providerSymbol:symbol,mic,exchange:mic,country:venue.country,currency,...(venue.quoteUnitScale?{quoteUnitScale:venue.quoteUnitScale}:{}),aliases,identityAdmission,latest:{date:p.lastDate,status:'LAST_VALID_SESSION'},history:{valid:true,observations:shortPoints.length,chartStatus:'CHART_LIMITED'},
  discoverChart:{...shortProof,ranges},provenance:fx?{provider:'FISCAL_AI',via:'FIRECRAWL_ALEXANDRIA',priceBasis:basis,priceSource:'FISCAL_CLOSE',closeOnly:true,companyKey:fx.companyKey,rightsRef:FISCAL_RIGHTS_REF,evidenceRef:p.evidenceRef.sha256}:{provider:'MARKETSTACK',priceBasis:'RAW_UNADJUSTED',evidenceRef:p.evidenceRef.sha256},adjustment:{status:'ADJUSTMENT_UNKNOWN'},discoverDisplay:display};
 const security=existing?{...structuredClone(existing),aliases:[...new Set([...existing.aliases,symbol])],listings:[l]}:{region:'EUROPE',securityId,companyId,instrumentId,name,ticker:symbol,canonicalTicker,isin:m.isin,shareClassId:'ISIN:'+m.isin,aliases:[symbol,canonicalTicker,name],primaryListingId:listingId,acceptance:'ACCEPTED',identity:{status:'VERIFIED'},
  indexes:venue.europe?EUROPE_INDEX_IDS.filter(i=>m.indexes.includes(i)).map(index=>({index,asOf:europeAsOf})):INDEXES.filter(i=>m.indexes.includes(i)).map(index=>({index,asOf})),
  logo:{status:'LOGO_FALLBACK',key:null,companyId,initial:(name.match(/[\p{L}\p{N}]/u)||['?'])[0].toUpperCase(),issuerCountry:m.issuer.country,evidenceRef:ADMISSION_POLICY.version+':'+companyId,reason:'NO_EXACT_OFFICIAL_ISSUER_CENTRAL_MATCH',blocksIdentity:false},
  listings:[l],cardFundamentals:{status:'MISSING',metrics:[],marketCap:null,quantInputReady:false}};
 security.homeCardQuality=Home.homeCardQuality({symbol:ticker,companyName:name,securityId,companyId,listingId,region:'EUROPE',currency,asOf:p.lastDate,price:{value:w1._window.points.at(-1)[1]},priceSeries:{points:w1._window.points},visualQualityStatus:w1._q.visualQualityStatus,logoQuality:existing?(existing.logo?.status==='LOGO_SUSPECT'?'LOGO_FALLBACK':existing.logo?.status):'LOGO_FALLBACK',performanceComparable:w1._segments.length===1,cardFundamentals:security.cardFundamentals});
 const provenance=fx?{provider:'FISCAL_AI',via:'FIRECRAWL_ALEXANDRIA',priceSource:'FISCAL_CLOSE',closeOnly:true,companyKey:fx.companyKey,rightsRef:FISCAL_RIGHTS_REF,sourceInputSha256:p.sourceInputSha256,immutableExclusionsSha256:p.immutableExclusionsSha256}
  :{provider:'MARKETSTACK',sourceInputSha256:p.sourceInputSha256,immutableExclusionsSha256:p.immutableExclusionsSha256};
 return {security,
  series:{securityId,listingId,range:'1Y',basis,currency,quoteUnit:currency,points:shortPoints,segments:shortSegments,sessionContinuity:'UNKNOWN',provenance:{...provenance,evidenceRef:shortProof.evidenceRef.sha256}},
  long:{securityId,listingId,range:'MAX',basis,currency,quoteUnit:currency,points,segments,sessionContinuity:'UNKNOWN',provenance:{...provenance,evidenceRef:p.evidenceRef.sha256}},
  ranges:Object.keys(ranges),migration:candidate.migration??null,summary:{securityId,isin:m.isin,lei:m.issuer.lei,providerSymbol:symbol,mic,currency,indexes:m.indexes,scope:scopeOf(m),...(candidate.migration?{migratedFrom:candidate.migration.from}:{}),...(typeException?{assetTypeException:typeException.basis}:{}),...(candidate.alternative?{alternativeSymbol:true}:{}),...(fx?{priceSource:'FISCAL_CLOSE',companyKey:fx.companyKey}:{}),...(candidate.replacesFiscal?{replacesFiscal:true}:{}),firstDate:p.firstDate,lastDate:p.lastDate,observations:p.observationCount,observations1Y:shortPoints.length,chart1Y:status1Y,...(suffixFrom?{publishedFrom:suffixFrom}:{})}};
}

/** Index tags of every published security from the membership files: German
 * index tags (and, with the blue-chip file, the European index tags) are
 * replaced by the current membership, other tags stay. */
export function retagIndexes(catalog,members,blue=null){
 const by=new Map(members.members.map(m=>[m.isin,m])),eu=new Map((blue?.members||[]).map(m=>[m.isin,m])),own=[...INDEXES,...(blue?EUROPE_INDEX_IDS:[])];let tagged=0;
 for(const s of catalog.securities){const m=by.get(s.isin),e=eu.get(s.isin),other=(s.indexes||[]).filter(i=>!own.includes(typeof i==='string'?i:i.index));
  s.indexes=[...(m?INDEXES.filter(i=>m.indexes.includes(i)).map(index=>({index,asOf:members.asOf})):[]),...(e?EUROPE_INDEX_IDS.filter(i=>e.indexes.includes(i)).map(index=>({index,asOf:blue.asOf})):[]),...other];if(m||e)tagged++;}
 return tagged;
}

/** Pure merge: baseline + built securities -> next projection (no I/O). */
export function mergeAdmission({baseline,members,blue=null,built,now,runSummary}){
 const catalog=structuredClone(baseline.catalog),known=new Set(catalog.securities.filter(s=>!isFiscalCloseSource(s)).map(s=>s.securityId)),replaced=[];
 for(const s of catalog.securities)for(const l of s.listings)delete l.discoverPublication;
 // Each new security must pass the unchanged gate on its own before it is appended.
 const admitted=[],rejected=[];
 for(const b of built){if(b.rejected){rejected.push(b.rejected);continue;}
  if(known.has(b.security.securityId)&&!b.migration){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,reason:'ALREADY_PUBLISHED'});continue;}
  let alone;try{alone=Sessions.refreshCatalog({securities:[b.security]},baseline.calendar,{now}).securities[0];}catch(e){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,providerSymbol:b.summary.providerSymbol,reason:'SESSION_PROOF_FAILED:'+e.message});continue;}
  const e=Admission.evaluate(alone,alone.listings[0],now);
  if(!e.DISCOVER_ELIGIBLE){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,providerSymbol:b.summary.providerSymbol,reason:'DISCOVER_ADMISSION_FAILED',admissionReasons:e.discoverReasonCodes});continue;}
  admitted.push(b);known.add(b.security.securityId);}
 // A symbol migration replaces the published security in place.
 // A Marketstack build (or the weekly Fiscal refresh) replaces the Fiscal-sourced entry of the same security in place
 // (identity, index tags and logo stay).
 const migratedIds=new Set(admitted.filter(b=>b.migration).map(b=>b.security.securityId));
 for(const b of admitted){const i=catalog.securities.findIndex(s=>s.securityId===b.security.securityId);
  if(b.migration){catalog.securities[i]=b.security;continue;}
  if(i<0){catalog.securities.push(b.security);continue;}
  const old=catalog.securities[i];if(!isFiscalCloseSource(old)||isFiscalCloseSource(b.security)&&!b.refreshesFiscal)throw Error('ADMISSION_WOULD_REPLACE_PRIMARY_SOURCE:'+b.security.securityId);
  catalog.securities[i]={...b.security,logo:old.logo,cardFundamentals:old.cardFundamentals??b.security.cardFundamentals,indexes:old.indexes};if(!b.refreshesFiscal)replaced.push(b.security.securityId);}
 const rebuilt=new Set(admitted.map(b=>b.security.securityId));
 const companyIds=new Set(catalog.companies.map(c=>c.companyId));for(const b of admitted)if(!companyIds.has(b.security.companyId)){catalog.companies.push({companyId:b.security.companyId});companyIds.add(b.security.companyId);}
 const tagged=retagIndexes(catalog,members,blue);
 const projected=Sessions.refreshCatalog(catalog,baseline.calendar,{now});
 // Previously blocked securities keep their recorded entry (reason of the last
 // refresh); every other one must still pass the unchanged gate.
 const prev=new Map((baseline.manifest.publication?.blocked||[]).map(b=>[b.securityId,b])),blocked=[];
 for(const s of projected.securities){const l=s.listings[0];if(prev.has(s.securityId)&&!rebuilt.has(s.securityId)){blocked.push(prev.get(s.securityId));continue;}
  const e=Admission.evaluate(s,l,now);if(e.DISCOVER_ELIGIBLE)continue;
  blocked.push({securityId:s.securityId,ticker:l.ticker,mic:l.mic,...Isolation.classify(null,[],e.discoverReasonCodes),admissionReasons:e.discoverReasonCodes});}
 const universe=projected.securities.length,preExcluded=(baseline.manifest.refresh?.preExcluded??[]).filter(x=>!migratedIds.has(x.securityId)),delisted=baseline.manifest.refresh?.delisted??[],counted=Isolation.counted(blocked,preExcluded,delisted),limit=Isolation.maxBlockedFor(universe);
 if(counted.length>limit)return {failure:'BLOCKED_SHARE_LIMIT_EXCEEDED:'+counted.length+'>'+limit,admitted,rejected};
 const publication=Isolation.build(blocked,now,sha,preExcluded,delisted,universe),flagged=new Map(publication.blocked.map(b=>[b.securityId,b]));
 for(const s of projected.securities){const b=flagged.get(s.securityId);s.listings[0].discoverPublication=b?{status:'BLOCKED',reasonClass:b.reasonClass,reasonCode:b.reasonCode}:{status:'ADMITTED'};}
 const wrong=projected.securities.filter(s=>Admission.evaluate(s,s.listings[0],now).DISCOVER_ELIGIBLE===flagged.has(s.securityId)).map(s=>s.securityId);
 if(wrong.length)return {failure:'PUBLICATION_ISOLATION_INCONSISTENT:'+wrong.slice(0,5).join(','),admitted,rejected};
 return {catalog:projected,publication,admitted,rejected,tagged,runSummary,preExcluded,replaced,failure:null};
}

/** Emits the merged projection into the producer-owned directory. */
/** calendar.json with the exact rule calendar of every MIC a new security
 * needs; entries of MICs already published stay unchanged. */
export function extendCalendar(calendar,mics){
 const out=structuredClone(calendar),ref=calendar.calendars.XETR;if(!ref)throw Error('XETR_PUBLICATION_CALENDAR_REQUIRED');
 const added=[];for(const mic of [...new Set(mics)].sort())if(!out.calendars[mic]){const c=micCalendar(mic,ref.coverageFrom,ref.coverageTo);out.calendars[mic]={mic,source:c.source,sourceSha256:CALENDAR_SOURCE_SHA256,coverageFrom:ref.coverageFrom,coverageTo:ref.coverageTo,sessions:c.sessions};added.push(mic);}
 out.calendars=Object.fromEntries(Object.keys(out.calendars).sort().map(k=>[k,out.calendars[k]]));
 return {calendar:out,added};
}

/** fiscalSource (second price path): the producer's own manifest section
 * (manifest.fiscalSource); with recordAdmission=false the Marketstack record
 * manifest.admission stays as it was (weekly Fiscal refresh). */
export async function writeAdmission({root,out,baseline,baselineDir=join(root,'discover/data/europe'),merged,members,membersSha256,blue=null,blueSha256=null,originalCalendar=baseline.calendar,now,skipped=[],deferred=[],recordAdmission=true,fiscalSource,universeSource=ADMISSION_POLICY.version}){
 const output=resolve(out);if(output.startsWith(resolve(root)+'/')&&output!==resolve(root,'discover/data/europe'))throw Error('OWNED_OUTPUT_PATH_REQUIRED');
 // Unchanged histories stay byte-identical; a separate output directory gets copies.
 if(output!==resolve(baselineDir))for(const d of ['series','series-long'])await cp(join(baselineDir,d),join(output,d),{recursive:true});
 const manifest=structuredClone(baseline.manifest);
 async function emit(name,data){const bytes=JSON.stringify(data)+'\n';if(bytes.includes('/workspace/')||bytes.includes('access_key')||bytes.includes('evidenceRoot')||bytes.includes('normalizedPath')||bytes.includes('rawResponseId'))throw Error('PRIVATE_EVIDENCE_DISCLOSURE');const path=join(output,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes);return{url:'/discover/data/europe/'+name,sha256:sha(bytes),bytes:Buffer.byteLength(bytes)};}
 if(manifest.refresh&&merged.preExcluded)manifest.refresh.preExcluded=merged.preExcluded;
 const newIds=new Set(merged.admitted.filter(b=>!b.migration&&!baseline.catalog.securities.some(s=>s.securityId===b.security.securityId)).map(b=>b.security.securityId));
 for(const b of merged.admitted){const id=b.security.securityId;manifest.series[id]=await emit('series/'+id+'.json',b.series);const bind=await emit('series-long/'+id+'.json',b.long);manifest.history[id]=Object.fromEntries(b.ranges.map(k=>[k,bind]));}
 const sortKeys=o=>Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]]));manifest.series=sortKeys(manifest.series);manifest.history=sortKeys(manifest.history);
 manifest.catalog=await emit('catalog.json',merged.catalog);manifest.calendar=await emit('calendar.json',baseline.calendar);
 // Only new MICs may be added; every published MIC keeps its calendar entry.
 if(manifest.calendar.sha256!==baseline.manifest.calendar.sha256){
  if(sha(JSON.stringify(originalCalendar)+'\n')!==baseline.manifest.calendar.sha256)throw Error('PUBLISHED_CALENDAR_CHANGED');
  for(const [mic,c] of Object.entries(originalCalendar.calendars))if(JSON.stringify(baseline.calendar.calendars[mic])!==JSON.stringify(c))throw Error('PUBLISHED_CALENDAR_CHANGED:'+mic);
  for(const k of Object.keys(originalCalendar))if(k!=='calendars'&&JSON.stringify(baseline.calendar[k])!==JSON.stringify(originalCalendar[k]))throw Error('PUBLISHED_CALENDAR_CHANGED:'+k);}
 manifest.generatedAt=now;manifest.securityCount=merged.catalog.securities.length;manifest.companyCount=new Set(merged.catalog.securities.map(s=>s.companyId)).size;
 manifest.universe={version:Isolation.UNIVERSE_VERSION,reviewedBaseline:Isolation.POLICY.reviewedBaseline,securityCount:manifest.securityCount,
  rule:'reviewed 449 (October 2026) plus securities admitted by scripts/marketstack/europe-discover-admission.mjs; never smaller than the reviewed baseline',
  admitted:[...(baseline.manifest.universe?.admitted||[]),...merged.admitted.filter(b=>newIds.has(b.security.securityId)).map(b=>({securityId:b.security.securityId,isin:b.summary.isin,admittedAt:now,source:universeSource}))]};
 manifest.publication=merged.publication;
 const r=merged.runSummary||{};
 if(fiscalSource)manifest.fiscalSource=fiscalSource;
 if(recordAdmission)manifest.admission={version:ADMISSION_POLICY.version,evaluatedAt:now,provider:'MARKETSTACK',membersSource:{path:'/'+MEMBERS_PATH,sha256:membersSha256,asOf:members.asOf},xetraReference:{sha256:members.xetraReference.sha256,dateLastUpdate:members.xetraReference.dateLastUpdate},
  requests:r.requests??0,reservedCredits:r.reservedCredits??0,actualBilledCredits:r.actualBilledCredits??'UNKNOWN',quota:r.quota??null,localListingRule:ADMISSION_POLICY.localListingRule,localListingRules:ADMISSION_POLICY.localListingRules,continuity:ADMISSION_POLICY.continuity,assetTypeExceptions:Object.entries(ASSET_TYPE_EXCEPTIONS).map(([isin,x])=>({isin,...x})),...(r.alternatives?{alternatives:r.alternatives}:{}),
  ...(blue?{europeMembersSource:{path:'/'+BLUE_CHIP_PATH,sha256:blueSha256,asOf:blue.asOf,sources:blue.sources.map(x=>({index:x.index,sha256:x.sha256,retrievedAt:x.retrievedAt}))},europe:ADMISSION_POLICY.europe}:{}),
  admitted:merged.admitted.filter(b=>!b.migration).map(b=>b.summary),migrated:merged.admitted.filter(b=>b.migration).map(b=>b.summary),rejected:[...skipped,...merged.rejected],deferred,indexTagged:merged.tagged,...(merged.replaced?.length?{replacedFiscal:merged.replaced}:{})};
 Isolation.verify(manifest,merged.catalog,sha);
 await emit('manifest.json',manifest);return manifest;
}

/** Search keyword for a provider symbol search: the first word of the index
 * or issuer name with at least three letters (e.g. "Schaeffler", "TKMS"). */
export const searchKeyword=member=>(String(member.name||'').match(/[\p{L}][\p{L}\p{N}]{2,}/u)||[null])[0];

/** Alternative provider symbols for candidates the provider rejected with HTTP
 * 422 (no_valid_symbols_provided). Per candidate one /tickerslist search on
 * XETR and at most ADMISSION_POLICY.alternatives.maxSymbols /tickers/{symbol}
 * lookups; a symbol is proven only if the provider reports exactly the
 * candidate's ISIN. Own credit ledger in a private subdirectory. */
export async function probeAlternatives({candidates,apiKey,fetchImpl,privateDir,maxCredits,sleep}){
 const out=privateRoot(privateDir),found=new Map();if(!candidates.length)return {found,requests:0,reservedCredits:0};
 const budget=createEuropeBudget(join(out,'credits.json'),{maxCredits,targetCredits:maxCredits,hardCap:ADMISSION_POLICY.hardCap,runId:'europe-discover-admission-alternatives'}),usage=usageLedger();
 const api=createAuditAdapter({apiKey,fetchImpl,sleep,sharedBudget:budget,maxCredits,maxRequests:ADMISSION_POLICY.hardCap,maxRetries:0,timeoutMs:90000,cacheTtlMs:0,minIntervalMs:fetchImpl?0:250,onResponse:async r=>usage.record(r.usageHeaders,r.retrievedAt)});
 for(const c of candidates){
  const keyword=searchKeyword(c.member),entry={keyword,triedSymbol:c.symbol,symbols:[],checked:[],provenSymbol:null};found.set(c.member.isin,entry);
  if(!keyword){entry.outcome='NO_SEARCH_KEYWORD';continue;}
  const res=await api.searchTicker(keyword,{exchange:ADMISSION_POLICY.mic,maxPages:1,limit:100});
  if(!res.ok){entry.outcome='SEARCH_FAILED:'+(res.reason||'UNKNOWN')+(res.status?':HTTP'+res.status:'');if(['authError','quotaExceeded','budgetExceeded','EUROPE_RUN_BUDGET_EXCEEDED'].includes(res.reason))break;continue;}
  const want=keyword.toLowerCase();
  entry.symbols=[...new Set((res.data||[]).map(o=>o.normalized).filter(n=>n.providerTicker&&n.providerTicker!==c.symbol&&(!n.providerExchange||n.providerExchange===ADMISSION_POLICY.mic)&&String(n.name||'').toLowerCase().includes(want)).map(n=>n.providerTicker))].sort().slice(0,ADMISSION_POLICY.alternatives.maxSymbols);
  for(const symbol of entry.symbols){const t=await api.getTicker(symbol);const isins=t.ok?[...new Set((t.observations||[]).map(o=>o.normalized.isin).filter(Boolean))]:[];entry.checked.push({symbol,ok:!!t.ok,isins});
   if(isins.length===1&&isins[0]===c.member.isin){entry.provenSymbol=symbol;break;}}
  entry.outcome=entry.provenSymbol?'ALTERNATIVE_SYMBOL_ISIN_PROVEN':entry.symbols.length?'ALTERNATIVE_SYMBOL_ISIN_NOT_PROVEN':'NO_ALTERNATIVE_SYMBOL_AT_PROVIDER';
 }
 const st=budget.status();budget.close();
 return {found,requests:st.requests,reservedCredits:st.estimatedCredits,...usage.summary()};
}

/** Verdict on the provider binding of a European candidate or a symbol
 * migration from one /tickers/{symbol} answer (pure). */
export function bindingVerdict(candidate,result){
 if(!result?.ok)return {ok:false,reason:'PROVIDER_TICKER_REQUEST_FAILED:'+(result?.reason||'MISSING')+(result?.status?':HTTP'+result.status:'')};
 const rows=(result.observations||[]).map(o=>o.normalized);if(rows.length!==1)return {ok:false,reason:'PROVIDER_TICKER_NOT_UNIQUE'};
 const r=rows[0],m=candidate.member,seen={reportedSymbol:r.providerTicker??null,isin:r.isin??null,mic:r.providerExchange??null,name:r.name??null};
 if(r.providerExchange!==candidate.mic)return {ok:false,reason:'PROVIDER_MIC_DIFFERS',seen};
 if(candidate.migration)return r.isin===m.isin?{ok:true,basis:ADMISSION_POLICY.symbolMigration.basis,seen}:{ok:false,reason:'PROVIDER_ISIN_DIFFERS',seen};
 const L=m.listing,iss=m.issuer;
 if(L.binding==='PROVIDER_ISIN_MATCH')return r.isin===m.isin?{ok:true,basis:L.binding,seen}:{ok:false,reason:'PROVIDER_ISIN_DIFFERS',seen};
 if((r.isin||null)!==(L.providerIsin||null))return {ok:false,reason:'PROVIDER_ISIN_CHANGED_SINCE_REVIEW',seen};
 const agrees=!!r.name&&(namesAgree(r.name,iss.legalName,...(iss.otherNames||[]))||acronymAgrees(r.name,iss.legalName)||!!REVIEWED_NAMES[m.isin]);
 return agrees?{ok:true,basis:L.binding,seen}:{ok:false,reason:'PROVIDER_NAME_DIFFERS_FROM_ISSUER',seen};
}

/** One /tickers/{symbol} request per candidate (own credit ledger). */
export async function verifyBindings({candidates,apiKey,fetchImpl,privateDir,maxCredits,sleep}){
 const out=privateRoot(privateDir),verdicts=new Map();if(!candidates.length)return {verdicts,requests:0,reservedCredits:0};
 const budget=createEuropeBudget(join(out,'credits.json'),{maxCredits,targetCredits:maxCredits,hardCap:ADMISSION_POLICY.hardCap,runId:'europe-discover-admission-bindings'}),usage=usageLedger();
 const api=createAuditAdapter({apiKey,fetchImpl,sleep,sharedBudget:budget,maxCredits,maxRequests:ADMISSION_POLICY.hardCap,maxRetries:0,timeoutMs:90000,cacheTtlMs:0,minIntervalMs:fetchImpl?0:250,onResponse:async r=>usage.record(r.usageHeaders,r.retrievedAt)});
 let stop=null;
 for(const c of candidates){
  if(stop){verdicts.set(c.securityId,{ok:false,reason:'PROVIDER_RUN_STOPPED:'+stop});continue;}
  const t=await api.getTicker(c.symbol);
  if(!t.ok&&['authError','quotaExceeded','budgetExceeded','EUROPE_RUN_BUDGET_EXCEEDED'].includes(t.reason))stop=t.reason;
  const v=bindingVerdict(c,t);verdicts.set(c.securityId,{...v,symbol:c.symbol,...(t.ok?{responseSha256:hash(t.raw??null)}:{})});
 }
 const st=budget.status();budget.close();
 return {verdicts,stopped:stop,requests:st.requests,reservedCredits:st.estimatedCredits,...usage.summary()};
}

const addSummary=(a,b)=>({...a,requests:a.requests+(b.requests||0),reservedCredits:a.reservedCredits+(b.reservedCredits||0),actualBilledCredits:typeof a.actualBilledCredits==='number'&&typeof b.actualBilledCredits==='number'?a.actualBilledCredits+b.actualBilledCredits:'UNKNOWN',quota:b.quota?.remaining!=null?b.quota:a.quota});

export async function admitPublication({root=process.cwd(),out,privateDir,now=new Date().toISOString(),apiKey=process.env.MARKETSTACK_API_KEY,fetchImpl,maxCredits=ADMISSION_POLICY.defaultMaxCredits,isins=null,limit=null,dryRun=false,reportPath,sleep,minQuotaRemaining=QUOTA_POLICY.minRemaining,baselineDir,membersPath=join(root,MEMBERS_PATH),blueChipPath=join(root,BLUE_CHIP_PATH),migrate=true,assetTypeExceptions=ASSET_TYPE_EXCEPTIONS,timeBudgetMinutes=null,replaceFiscal=false,clock=Date.now,log=line=>console.log(line),rehearsal=false}={}){
 if(!out)throw Error('EXPLICIT_OUTPUT_REQUIRED');
 // Time budget (run 50615258474 hung for the whole job): after it no further
 // history request starts; the remaining candidates are deferred (not rejected,
 // not known-invalid) and what was collected is still built and written.
 const started=clock(),budgetMin=timeBudgetMinutes===null||timeBudgetMinutes===undefined||timeBudgetMinutes===''?null:Number(timeBudgetMinutes);
 if(budgetMin!==null&&!(Number.isFinite(budgetMin)&&budgetMin>0))throw Error('INVALID_TIME_BUDGET');
 const deadline=budgetMin===null?null:started+budgetMin*60000,minutes=()=>((clock()-started)/60000).toFixed(1);
 maxCredits=Number(maxCredits);if(!Number.isSafeInteger(maxCredits)||maxCredits<1||maxCredits>ADMISSION_POLICY.hardCap)throw Error('INVALID_CREDIT_CAP');
 const baseline0=await loadBaseline(root,baselineDir??join(root,'discover/data/europe')),membersBytes=await readFile(membersPath),members=JSON.parse(membersBytes);
 let blueBytes=null;try{blueBytes=await readFile(blueChipPath);}catch(e){if(e.code!=='ENOENT')throw e;}
 const blue=blueBytes?JSON.parse(blueBytes):null;
 const sel=admissionCandidates(members,baseline0.catalog,{isins,limit:limit?Number(limit):null,knownInvalid:isins?null:knownInvalidCandidates(baseline0.manifest),blue,replaceFiscal:replaceFiscal===true||replaceFiscal==='true'}),{skipped,deferred}=sel;
 const migrations=migrate&&String(migrate)!=='false'?migrationCandidates(baseline0.manifest,baseline0.catalog,{want:isins?new Set(isins):null}):[];
 let candidates=[...migrations,...sel.candidates];
 const today=new Date(now).toISOString().slice(0,10);let checked=candidates.filter(c=>venueOf(c).europe);
 // A symbol migration requests only its overlap window and the newer sessions (append only), never the history.
 const opOf=c=>{const v=venueOf(c),w=c.migration?migrationWindow(baseline0.long.get(c.securityId)):null;return {securityId:c.securityId,listing:{securityId:c.securityId,listingId:c.listingId,providerTicker:c.symbol,mic:v.mic,currency:v.currency,isin:c.member.isin},from:w?w.from:v.historyFrom,to:today,pages:w?MIGRATION_APPEND.pages:v.maxPages};};
 const worst=estimateEuropeBatch([...checked.map(c=>({endpoint:'/tickers/{symbol}',pages:1,attempts:1})),...candidates.map(c=>{const o=opOf(c);return {endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:o.pages,attempts:1};})]);
 const plan={candidates:candidates.map(c=>({isin:c.member.isin,securityId:c.securityId,providerSymbol:c.symbol,mic:venueOf(c).mic,indexes:c.member.indexes,...(c.migration?{migratedFrom:c.migration.from}:{})})),skipped,deferred:[...deferred],bindingChecks:checked.length,requestsAtLeast:checked.length+candidates.length,worstCaseCredits:worst.credits,maxCredits};
 if(worst.credits>maxCredits)throw Error('PLANNED_REQUESTS_EXCEED_CREDIT_CAP:'+worst.credits+'>'+maxCredits);
 // New proofs bind the published calendar entry of their MIC. A rule change
 // since the last refresh is accepted only if the current rules reproduce the
 // published sessions of that MIC exactly; otherwise the daily refresh first
 // carries the change into the publication.
 const calendarSha=new Map();
 for(const mic of new Set(candidates.map(c=>venueOf(c).mic))){const e=baseline0.calendar.calendars[mic];if(!e){calendarSha.set(mic,CALENDAR_SOURCE_SHA256);continue;}
  if(e.sourceSha256!==CALENDAR_SOURCE_SHA256&&JSON.stringify(micCalendar(mic,e.coverageFrom,e.coverageTo).sessions)!==JSON.stringify(e.sessions))throw Error('CALENDAR_REFRESH_REQUIRED:'+mic);
  calendarSha.set(mic,e.sourceSha256);}
 for(const c of candidates)c.calendarSha256=calendarSha.get(venueOf(c).mic);
 // Offline rehearsal of every symbol migration (no provider request, no credit):
 // the same run with a simulated provider that answers the published closes.
 // A migration the continuity gate or the publication gates would refuse is
 // not requested; a failing publication stops the run before the first request.
 const migrationRejected=[];
 if(!rehearsal&&candidates.some(c=>c.migration)){
  const migs=candidates.filter(c=>c.migration),tmp=await mkdtemp(join(tmpdir(),'vu-migration-rehearsal-'));let r;
  try{r=await admitPublication({root,out:join(tmp,'out'),privateDir:join(tmp,'private'),now,apiKey:REHEARSAL_KEY,fetchImpl:rehearsalTransport({baseline:baseline0,candidates:migs,now}),maxCredits:ADMISSION_POLICY.hardCap,isins:migs.map(c=>c.member.isin),sleep:async()=>{},minQuotaRemaining:0,baselineDir:baselineDir??join(root,'discover/data/europe'),membersPath,blueChipPath,migrate:true,assetTypeExceptions,log:()=>{},rehearsal:true});}
  catch(e){if(reportPath)await writeFile(reportPath,JSON.stringify({plan,failure:'MIGRATION_REHEARSAL_FAILED:'+e.message},null,1)+'\n');throw Error('MIGRATION_REHEARSAL_FAILED:'+e.message);}
  finally{await rm(tmp,{recursive:true,force:true});}
  const ok=new Set(r.migrated.map(x=>x.securityId));
  for(const c of migs)if(!ok.has(c.securityId)){const x=r.rejected.find(y=>y.securityId===c.securityId);migrationRejected.push({isin:c.member.isin,name:c.member.name,securityId:c.securityId,providerSymbol:c.symbol,indexes:c.member.indexes,scope:'SYMBOL_MIGRATION',migration:c.migration,reason:'MIGRATION_REHEARSAL_FAILED:'+(x?.reason||'NOT_MIGRATED'),...(x?.admissionReasons?{admissionReasons:x.admissionReasons}:{})});}
  plan.rehearsal={migrations:migs.length,passed:ok.size,failed:migrationRejected.map(x=>({securityId:x.securityId,reason:x.reason})),provider:'NONE_SIMULATED_PUBLISHED_CLOSES'};
  candidates=candidates.filter(c=>!c.migration||ok.has(c.securityId));checked=candidates.filter(c=>venueOf(c).europe);
  const est=estimateEuropeBatch([...checked.map(()=>({endpoint:'/tickers/{symbol}',pages:1,attempts:1})),...candidates.map(c=>{const o=opOf(c);return {endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:o.pages,attempts:1};})]);
  Object.assign(plan,{candidates:plan.candidates.filter(x=>candidates.some(c=>c.securityId===x.securityId)),bindingChecks:checked.length,requestsAtLeast:checked.length+candidates.length,worstCaseCredits:est.credits});
  log('EUROPE-ADMISSION-PROGRESS migration rehearsal: '+ok.size+' of '+migs.length+' pass the continuity and publication gates offline');
 }
 const migrationOnly=candidates.length>0&&candidates.every(c=>c.migration)||!candidates.length&&migrationRejected.length>0;
 if(dryRun){if(reportPath)await writeFile(reportPath,JSON.stringify({plan},null,1)+'\n');return {dryRun:true,plan,requests:0};}
 const {calendar,added:calendarAdded}=extendCalendar(baseline0.calendar,candidates.map(c=>venueOf(c).mic)),baseline={...baseline0,calendar};
 let summary={requests:0,reservedCredits:0,...usageLedger().summary()};const bindingRejected=[];
 // European bindings: checked again in this run before any history request.
 if(checked.length){const b=await verifyBindings({candidates:checked,apiKey,fetchImpl,privateDir:join(privateDir,'bindings'),maxCredits:checked.length,sleep});summary=addSummary(summary,b);
  log('EUROPE-ADMISSION-PROGRESS bindings '+checked.length+' checked, '+[...b.verdicts.values()].filter(v=>v.ok).length+' confirmed, credits '+summary.reservedCredits+', '+minutes()+' min');
  if(b.stopped){if(reportPath)await writeFile(reportPath,JSON.stringify({plan,run:summary,failure:'PROVIDER_RUN_STOPPED:'+b.stopped},null,1)+'\n');throw Error('PROVIDER_RUN_STOPPED:'+b.stopped);}
  candidates=candidates.filter(c=>{const v=b.verdicts.get(c.securityId);if(!v)return true;if(v.ok){c.bindingCheck={basis:v.basis,responseSha256:v.responseSha256,checkedAt:now,reportedSymbol:v.seen?.reportedSymbol??null};return true;}
   bindingRejected.push({isin:c.member.isin,name:c.member.name,securityId:c.securityId,providerSymbol:c.symbol,indexes:c.member.indexes,scope:c.migration?'SYMBOL_MIGRATION':scopeOf(c.member),reason:'PROVIDER_BINDING_NOT_CONFIRMED:'+v.reason,...(v.seen?{seen:v.seen}:{}),...(c.migration?{migration:c.migration}:{})});return false;});}
 const operations=candidates.map(opOf);
 let results=new Map();
 const timeDeferred=[];
 if(operations.length){const base=summary.reservedCredits,progress=p=>log('EUROPE-ADMISSION-PROGRESS history '+p.done+'/'+p.total+' (with data '+p.ok+', failed '+p.failed+(p.notAttempted?', not started '+p.notAttempted:'')+'), credits '+(base+p.reservedCredits)+(p.quotaRemaining!==null?', quota remaining '+p.quotaRemaining:'')+', '+minutes()+' min');
  const c=await collect({operations:operations.map(({pages,...o})=>o),apiKey,fetchImpl,privateDir,maxCredits:maxCredits-summary.reservedCredits,sleep,minRemaining:Number(minQuotaRemaining),maxPages:Math.max(...operations.map(o=>o.pages)),runId:'europe-discover-admission',deadline,clock,onProgress:progress});results=c.results;summary=addSummary(summary,c.summary);
  if(c.summary.timeBudgetReached){candidates=candidates.filter(x=>{if(results.get(x.securityId)?.reason!==TIME_BUDGET_REASON)return true;timeDeferred.push(x.member.isin);results.delete(x.securityId);return false;});
   summary.timeBudget={minutes:budgetMin,reached:true,deferred:timeDeferred.length};log('EUROPE-ADMISSION-PROGRESS time budget of '+budgetMin+' min reached: '+timeDeferred.length+' candidates deferred to the next run');}
  if(c.summary.terminalReason){summary.terminalReason=c.summary.terminalReason;if(reportPath)await writeFile(reportPath,JSON.stringify({plan,run:summary,failure:'PROVIDER_RUN_STOPPED:'+summary.terminalReason},null,1)+'\n');throw Error('PROVIDER_RUN_STOPPED:'+summary.terminalReason);}}
 // German candidates rejected with HTTP 422: one alternative-symbol search each
 // on XETR, then one /eod history request for every symbol bound to the ISIN.
 let alternatives=null;const invalid=candidates.filter(c=>{const r=results.get(c.securityId);return !venueOf(c).europe&&r&&!r.ok&&String(r.reason).includes(ADMISSION_POLICY.alternatives.providerErrorType);});
 const left=()=>maxCredits-(summary.reservedCredits||0);
 if(invalid.length&&left()>=1+ADMISSION_POLICY.alternatives.maxSymbols&&(deadline===null||clock()<deadline)){
  alternatives=await probeAlternatives({candidates:invalid,apiKey,fetchImpl,privateDir:join(privateDir,'alternatives'),maxCredits:left(),sleep});
  summary=addSummary(summary,alternatives);
  const proven=invalid.filter(c=>alternatives.found.get(c.member.isin)?.provenSymbol).map(c=>({...c,...coordinates(c.member,alternatives.found.get(c.member.isin).provenSymbol),alternative:{symbol:alternatives.found.get(c.member.isin).provenSymbol,originalSymbol:c.symbol,basis:'PROVIDER_TICKER_ISIN_MATCH'}}));
  const ops=proven.map(opOf);
  const altWorst=estimateEuropeBatch(ops.map(o=>({endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:o.pages,attempts:1}))).credits;
  if(ops.length&&altWorst<=left()){const c2=await collect({operations:ops.map(({pages,...o})=>o),apiKey,fetchImpl,privateDir:join(privateDir,'alternatives-eod'),maxCredits:left(),sleep,minRemaining:Number(minQuotaRemaining),maxPages:ADMISSION_POLICY.maxPagesPerListing,runId:'europe-discover-admission-alternatives-eod'});
   for(const [k,v] of c2.results)results.set(k,v);for(const c of proven){const i=candidates.findIndex(x=>x.member.isin===c.member.isin);candidates[i]=c;}
   summary=addSummary(summary,c2.summary);}
  for(const c of candidates){const a=alternatives.found.get(c.member.isin);if(a&&!c.alternative)c.alternativeSearch={keyword:a.keyword,outcome:a.outcome,symbols:a.symbols,checked:a.checked};}
  summary.alternatives={candidates:invalid.length,requests:alternatives.requests,outcomes:Object.fromEntries([...alternatives.found].map(([k,v])=>[k,v.outcome]))};
 }
 const calendarTo=baseline.calendar.calendars.XETR?.coverageTo;if(!calendarTo)throw Error('XETR_PUBLICATION_CALENDAR_REQUIRED');
 const sourcesOf=m=>blue?hash(blue.sources.filter(x=>(m.indexes||[]).includes(x.index)).map(x=>({index:x.index,url:x.url,sha256:x.sha256,retrievedAt:x.retrievedAt}))):null;
 const migBuilt=appendMigrations({items:candidates.filter(c=>c.migration).map(c=>({candidate:c,result:results.get(c.securityId)})),baseline,now}),migById=new Map(candidates.filter(c=>c.migration).map((c,i)=>[c.securityId,migBuilt[i]]));
 const built=candidates.map(c=>c.migration?migById.get(c.securityId):buildSecurity({candidate:c,result:results.get(c.securityId),now,calendarTo,xetraSha256:members.xetraReference.sha256,asOf:members.asOf,exceptions:assetTypeExceptions,europeAsOf:blue?.asOf??null,indexSourcesSha256:sourcesOf(c.member)}));
 const merged=mergeAdmission({baseline,members,blue,built,now,runSummary:summary});
 merged.rejected=[...migrationRejected,...bindingRejected,...merged.rejected];
 // A run of symbol migrations only writes nothing (no commit) when none of them passed.
 if(!merged.failure&&migrationOnly&&!merged.admitted.length)merged.failure='NO_SYMBOL_MIGRATION_PASSED:'+merged.rejected.filter(x=>x.scope==='SYMBOL_MIGRATION').map(x=>x.securityId+'='+x.reason).join(',');
 deferred.push(...timeDeferred);
 const report={plan,run:summary,calendarAdded,admitted:merged.admitted.filter(b=>!b.migration).map(b=>b.summary),migrated:merged.admitted.filter(b=>b.migration).map(b=>b.summary),rejected:[...skipped,...merged.rejected],deferred,failure:merged.failure,universe:{before:baseline.catalog.securities.length,after:merged.catalog?.securities.length??null},blocked:merged.publication?.blockedCount??null,maxBlocked:merged.publication?.policy.maxBlocked??null};
 if(reportPath)await writeFile(reportPath,JSON.stringify(report,null,1)+'\n');
 log('EUROPE-ADMISSION-PROGRESS built: '+report.admitted.length+' admitted, '+report.migrated.length+' migrated, '+report.rejected.length+' rejected, '+deferred.length+' deferred, credits '+summary.reservedCredits+', '+minutes()+' min');
 if(merged.failure)throw Error(merged.failure);
 await writeAdmission({root,out,baseline,baselineDir:baselineDir??join(root,'discover/data/europe'),merged,members,membersSha256:sha(membersBytes),blue,blueSha256:blueBytes?sha(blueBytes):null,originalCalendar:baseline0.calendar,now,skipped,deferred});
 return report;
}
