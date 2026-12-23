/** Controlled, append-only Close refresh of the published Europe Discover projection.
 *
 * Baseline: the producer-owned, hash-bound artifacts in discover/data/europe.
 * Every published file is verified against the manifest before use.
 * New data: one bounded Marketstack /eod request per primary listing, from the
 * last published session to the run date. Provider RAW stays in a private
 * directory outside the repository; only hashes reach the public provenance.
 * Rules: existing prices, quarantines, identity and exclusion proofs are never
 * changed; a new observation must pass the unchanged Close evaluator
 * (europe-discover-chart-quality.mjs) and match the published overlap close.
 * Any conflict holds that security at its previous data (it then turns
 * stale through the unchanged freshness gate); nothing is interpolated.
 * Publication: per-stock isolation (core/europe-publication-isolation.js).
 * The published universe (manifest.securityCount: the reviewed 449 plus the
 * securities added by the admission producer, europe-discover-admission.mjs)
 * stays published; each security is admitted only
 * if it passes the unchanged admission gate on its own, otherwise it is listed
 * as BLOCKED with a reason (no chart, no price). More than 5 % blocked
 * (Isolation.maxBlockedFor(universe), 22 of 449) abort the whole publication; known-invalid symbols pre-excluded from this
 * run's requests are not counted (they carry no information about the run).
 * Known-invalid provider symbols: a listing whose last real request was
 * rejected with HTTP 422 no_valid_symbols_provided (recorded in the previous
 * manifest's refresh.held and publication.blocked) is not requested again;
 * it stays BLOCKED with the identical reason code and its provenance
 * (refresh.preExcluded). Only an explicit re-probe requests it again.
 * Calendar: rule-based exact-MIC sessions (core/europe-exchange-calendar.js)
 * over a window derived from the data dates and the run date; the producer
 * refuses to run unless that calendar reproduces every published 1Y display
 * window of the baseline bit for bit. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {gzipSync} from 'node:zlib';
import {evaluateCloseChart} from './europe-discover-chart-quality.mjs';
import {assessContinuity,safeDisplayWindow,safeSegments,POLICY as CONTINUITY} from '../discover/europe-chart-continuity.mjs';
import {createEuropeBudget,estimateEuropeBatch} from './europe-credits.mjs';
import {privateRoot} from './europe-ingestion.mjs';
const require=createRequire(import.meta.url);
const Calendar=require('../../core/europe-exchange-calendar.js'),Sessions=require('../../core/europe-session-proof.js'),Admission=require('../../core/europe-discover-eligibility.js'),Home=require('../../core/discover-universe.js'),Isolation=require('../../core/europe-publication-isolation.js');
const {createAuditAdapter}=require('../../providers/marketstack/audit-adapter.js');
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const DAY=86400000,shift=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
// Conservative reservation: one credit per listing request; the published
// listings plus at most one extra page each stay below the hard cap.
// 20.12.2026 (europaeische Leitindizes, Universum ~780): Regellauf etwa ein
// Credit je Notierung, Obergrenze 1,000 je Lauf; hardCap deckt den
// schlechtesten Fall (2 Seiten je Notierung) fuer bis zu 900 Notierungen.
export const REFRESH_LIMITS=Object.freeze({defaultMaxCredits:1000,hardCap:1800,maxPagesPerListing:2,retryPasses:1});
// Monthly quota protection across all runs and all Marketstack consumers:
// a run never starts (from the last observed remainder of the same month) and
// never continues (from the live x-quota-remaining header) when its remaining
// requests would push the account below this reserve. No extra request is
// made to read the quota: the first billed /eod response carries it.
export const DELISTING_NOTICES='providers/marketstack/europe-delisting-notices.json';
export const QUOTA_POLICY=Object.freeze({minRemaining:5000});
export const TIME_BUDGET_REASON='TIME_BUDGET_REACHED';
// Deterministic provider rejection: Marketstack answers HTTP 422
// no_valid_symbols_provided for a symbol it does not serve. Repeating the
// request the next day (or in the retry pass) only costs credits. The evidence
// is the previous refresh itself: the security was held with exactly this
// reason after a real request and is published as BLOCKED with the same code.
export const KNOWN_INVALID_POLICY=Object.freeze({providerErrorType:'no_valid_symbols_provided',holdReason:'providerError:no_valid_symbols_provided:HTTP422',reasonCode:'PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422',reasonClass:'PROVIDER_DATA_UNAVAILABLE',source:'PREVIOUS_REFRESH_PROVIDER_REJECTION'});
export const CALENDAR_SOURCE_SHA256=hash({version:Calendar.VERSION,rules:Calendar.RULES,window:Calendar.WINDOW});
const visualStatus=q=>q.breaks.some(b=>['UNKNOWN_BREAK','UNSAFE_BREAK'].includes(b.classification))?'CHART_BLOCKED':q.largeGapCount===0&&q.breaks.length===0&&q.missingRatio<=CONTINUITY.readyMissingRatio?'CHART_READY':'CHART_LIMITED';
export const yearBefore=d=>(+d.slice(0,4)-1)+d.slice(4);
// Tageswerte neben dem Schluss (Owner 20.12.2026, Europa 1T „Letzter Handelstag“): Eröffnung, Hoch und Tief aus den
// normalisierten /eod-Beobachtungen desselben Laufs, nur für Tage, deren veröffentlichter Schluss exakt dem Schluss der
// Beobachtung entspricht, und nie für ergänzte Schlusskurse (provenance.fill, nur Schluss). Die Schlussreihe (points,
// segments) bleibt byte-gleich; die Zeilen stehen getrennt in `ohlc` und laufen rollierend über die letzten 260 Sitzungen.
export const OHLC_POLICY=Object.freeze({version:'europe-ohlc-1',maxSessions:260});
const ohlcNum=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:null;
export function ohlcRows({previous,points,observations,fillDates,maxSessions=OHLC_POLICY.maxSessions}){
 const close=new Map((points||[]).map(p=>[p[0],p[1]])),fill=new Set(fillDates||[]),rows=new Map();
 const valid=(d,o,h,l)=>{const c=close.get(d);return c!==undefined&&!fill.has(d)&&[o,h,l].every(v=>ohlcNum(v)!==null)&&h>=Math.max(o,c,l)&&l<=Math.min(o,c,h);};
 if(previous&&previous.version===OHLC_POLICY.version&&Array.isArray(previous.rows))for(const r of previous.rows)if(Array.isArray(r)&&r.length===4&&valid(r[0],r[1],r[2],r[3]))rows.set(r[0],r.slice());
 const seen=new Map();
 for(const o of observations||[]){
  const n=o&&o.normalized,d=n&&n.tradingDate;
  if(!d||!close.has(d)||ohlcNum(n.close)!==close.get(d))continue;
  if(!seen.has(d))seen.set(d,new Set());seen.get(d).add(JSON.stringify([n.open,n.high,n.low]));
 }
 // Widersprechen sich zwei Beobachtungen desselben Tages, gilt keine von beiden (auch keine ältere Zeile).
 for(const [d,v]of seen){if(v.size!==1){rows.delete(d);continue;}const [o,h,l]=JSON.parse([...v][0]);if(valid(d,o,h,l))rows.set(d,[d,o,h,l]);}
 const out=[...rows.values()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).slice(-maxSessions);
 return out.length?{version:OHLC_POLICY.version,basis:'RAW_UNADJUSTED',columns:['date','open','high','low'],close:'points',maxSessions,rows:out}:null;
}

async function readBound(root,binding){const bytes=await readFile(join(root,binding.url.slice(1)));if(sha(bytes)!==binding.sha256||bytes.length!==binding.bytes)throw Error('PUBLISHED_ARTIFACT_HASH_MISMATCH:'+binding.url);return JSON.parse(bytes);}

/** Verifies the complete published hash chain and returns the baseline. */
export async function loadBaseline(root,dir=join(root,'discover/data/europe')){
 const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8')),registry=await readFile(join(root,'core/rights/marketstack-display.json')),rights=JSON.parse(registry);
 if(manifest.publicationAllowed!==true||!Number.isSafeInteger(manifest.securityCount)||sha(registry)!==manifest.rightsEvidence?.sha256||rights.status!=='CONFIRMED_BY_OWNER'||rights.rawRedistribution!==false||!rights.display||!rights.commercial||rights.evidenceRef!==manifest.rights?.evidenceRef)throw Error('OWNER_DISPLAY_EVIDENCE_REQUIRED');
 const fileRoot=dir.endsWith('discover/data/europe')?resolve(dir,'../../..'):root;
 const catalog=await readBound(fileRoot,manifest.catalog),calendar=await readBound(fileRoot,manifest.calendar);
 // The universe size is recorded (manifest.securityCount, manifest.universe) and
 // bound by Isolation.verify; catalog and series must match it exactly.
 if(catalog.securities?.length!==manifest.securityCount||Object.keys(manifest.series).length!==manifest.securityCount)throw Error('PUBLISHED_UNIVERSE_SET_REQUIRED');
 // The full universe stays published; the blocked list must match the catalog flags.
 Isolation.verify(manifest,catalog,sha);
 const series=new Map(),long=new Map();
 for(const s of catalog.securities){const l=s.listings[0],p=l.discoverChart,one=await readBound(fileRoot,manifest.series[s.securityId]),h=manifest.history?.[s.securityId]?.MAX;
  if(hash(one.points)!==p.pointsSha256||hash(one.segments)!==p.segmentsSha256||!h)throw Error('PUBLISHED_SERIES_PROOF_MISMATCH:'+s.securityId);
  const max=await readBound(fileRoot,h);if(hash(max.points)!==p.ranges.MAX.pointsSha256||hash(max.segments)!==p.ranges.MAX.segmentsSha256)throw Error('PUBLISHED_HISTORY_PROOF_MISMATCH:'+s.securityId);
  series.set(s.securityId,one);long.set(s.securityId,max);}
 return {manifest,catalog,calendar,series,long,rights};
}

/** Known-invalid symbols from the recorded evidence of the previous refresh
 * (no provider request). A security qualifies only if (a) refresh.held lists
 * it with the exact 422 no_valid_symbols_provided reason, (b) the hash-bound
 * publication.blocked list carries it with the same reason class and code and
 * (c) its provider symbol and MIC are unchanged since the last real request.
 * lastProbedAt is the evaluation time of the last run that actually sent the
 * request; it is carried forward unchanged while the symbol stays excluded. */
export function knownInvalidSymbols(manifest,catalog){
 const r=manifest?.refresh,p=manifest?.publication,K=KNOWN_INVALID_POLICY;
 if(!r||!p||!Array.isArray(r.held)||!Array.isArray(p.blocked)||typeof r.evaluatedAt!=='string')return [];
 const held=new Set(r.held.filter(h=>h&&h.reason===K.reasonCode).map(h=>h.securityId)),prev=new Map((Array.isArray(r.preExcluded)?r.preExcluded:[]).map(x=>[x.securityId,x])),listings=new Map(catalog.securities.map(s=>[s.securityId,s.listings[0]]));
 const out=[];
 for(const b of p.blocked){const l=listings.get(b?.securityId),old=prev.get(b?.securityId);
  if(!l||!held.has(b.securityId)||b.reasonClass!==K.reasonClass||b.reasonCode!==K.reasonCode)continue;
  if(old&&(old.providerSymbol!==l.providerSymbol||old.mic!==l.mic||typeof old.lastProbedAt!=='string'))continue;
  out.push({securityId:b.securityId,ticker:b.ticker??l.ticker??null,providerSymbol:l.providerSymbol,mic:l.mic,reasonClass:K.reasonClass,reasonCode:K.reasonCode,source:K.source,lastProbedAt:old?old.lastProbedAt:r.evaluatedAt});}
 return out.sort((a,b)=>a.securityId<b.securityId?-1:a.securityId>b.securityId?1:0);
}

/** Delisted securities (register produced by this run, manifest
 * refresh.delisted) from the official notices in
 * providers/marketstack/europe-delisting-notices.json: a notice bound to the
 * listing (securityId, ISIN, provider symbol, MIC) plus either the effective
 * date reached or no published close for at least minSessionsWithoutClose
 * sessions of the exact MIC since the last published close. The security keeps
 * its identity in the published universe, is not requested again and is published
 * as BLOCKED/DELISTED without price. No provider request. */
export function europeDelistings(notices,catalog,now){
 if(!notices)return [];
 if(notices.schema!=='vu-europe-delisting-notices-1'||!Array.isArray(notices.notices)||!Number.isInteger(notices.policy?.minSessionsWithoutClose)||notices.policy.minSessionsWithoutClose<1)throw Error('EUROPE_DELISTING_NOTICES_INVALID');
 const today=new Date(now).toISOString().slice(0,10),min=notices.policy.minSessionsWithoutClose,byId=new Map(catalog.securities.map(s=>[s.securityId,s])),out=[];
 for(const n of notices.notices){const s=byId.get(n?.securityId),l=s?.listings?.[0];
  if(!s||!l||n.isin!==s.isin||n.providerSymbol!==l.providerSymbol||n.mic!==l.mic||!Array.isArray(n.sources)||!n.sources.length||!n.sources.every(x=>typeof x?.url==='string'&&x.url.startsWith('https://')))throw Error('EUROPE_DELISTING_NOTICE_NOT_BOUND:'+n?.securityId);
  const last=l.discoverChart.lastDate,sessions=shift(last,1)>today?0:Calendar.sessions(l.mic,shift(last,1),today).filter(x=>x.date>last&&x.date<=today).length;
  const effective=typeof n.effectiveDate==='string'&&n.effectiveDate<=today;
  out.push({securityId:s.securityId,isin:s.isin,ticker:l.ticker,providerSymbol:l.providerSymbol,mic:l.mic,kind:n.kind,announcedAt:n.announcedAt,effectiveDate:n.effectiveDate??null,lastPublishedClose:last,sessionsWithoutClose:sessions,minSessionsWithoutClose:min,
   status:effective||sessions>=min?'DELISTED':'ANNOUNCED',basis:effective?'EFFECTIVE_DATE_REACHED':sessions>=min?'NOTICE_AND_NO_CLOSE':'NOTICE_ONLY',noticeSha256:hash(n)});}
 return out.sort((a,b)=>a.securityId<b.securityId?-1:a.securityId>b.securityId?1:0);
}

/** Verified re-acceptance of a price hold (09.12.2026). A conflict between the
 * published series and the provider (OVERLAP_CLOSE_CONFLICT: the provider
 * revised the last published close; UNEXPLAINED_CLOSE_DISCONTINUITY_AT_JOIN:
 * the first new close is a factor of 2 away) used to hold a security forever.
 * It is now re-accepted once two runs on different days observed the
 * identical conflict (same date, same published close, same provider close);
 * the published prices stay unchanged, the new closes start a new segment
 * (never joined), and the unchanged continuity and admission gates decide
 * about the display. The evidence of the first run is carried in
 * manifest.refresh.held[].evidence. */
export const REACCEPT_POLICY=Object.freeze({kinds:['OVERLAP_CLOSE_CONFLICT','UNEXPLAINED_CLOSE_DISCONTINUITY_AT_JOIN'],minDistinctRunDays:2});
const sameConflict=(a,b)=>!!a&&!!b&&['kind','date','publishedClose','providerClose'].every(k=>a[k]===b[k]);
/** previous: the security's entry in the previous manifest's refresh.held. */
export function reacceptance(previous,evidence,now){
 if(!evidence||!REACCEPT_POLICY.kinds.includes(evidence.kind)||!Number.isFinite(evidence.providerClose)||evidence.providerClose<=0)return null;
 const p=(Array.isArray(previous?.evidence)?previous.evidence:[]).find(e=>sameConflict(e,evidence));
 if(!p||typeof p.observedAt!=='string'||p.observedAt.slice(0,10)>=new Date(now).toISOString().slice(0,10))return null;
 return {...evidence,firstObservedAt:p.observedAt,acceptedAt:new Date(now).toISOString(),rule:'IDENTICAL_PROVIDER_CONFLICT_ON_TWO_RUN_DAYS_NEW_SEGMENT'};
}
/** Evidence as carried into refresh.held: the first observation time stays. */
function carryEvidence(previous,list,now){
 const prev=Array.isArray(previous?.evidence)?previous.evidence:[];
 return list.map(e=>{const p=prev.find(x=>sameConflict(x,e));return {kind:e.kind,date:e.date,publishedClose:e.publishedClose,providerClose:e.providerClose,observedAt:p&&typeof p.observedAt==='string'?p.observedAt:new Date(now).toISOString()};});
}

/** Second price path (20.12.2026): German index members that Marketstack
 * cannot serve carry Fiscal.ai daily closes as their series source
 * (scripts/firecrawl/europe-fiscal-close-source.mjs). Their chart proof has
 * quoteBasis.kind FISCAL_CLOSE; the Marketstack refresh never requests them
 * (their symbol is unknown to Marketstack) and leaves prices and proofs
 * unchanged; the unchanged gates still judge their freshness. */
/** Fiscal-Tageskurse (23.12.2026, scripts/firecrawl/europe-fiscal-daily.mjs, Schalter core/registry/europe-price-source.json):
 * Toleranz fuer den Ueberlappungsvergleich, wenn der letzte veroeffentlichte Schluss aus Fiscal stammt, und der
 * Herkunftsblock provenance.closeSource (Tage aus Fiscal). Ohne Fiscal-Tage wirkt beides nicht. */
export const FISCAL_DAILY_TOLERANCE=0.005;
export function FISCAL_DAILY_PROVENANCE(prev,dates,now){const all=[...new Set([...(prev?.dates||[]),...dates])].sort();return {kind:'FISCAL_DAILY_CLOSE',version:'europe-fiscal-daily-1',provider:'FISCAL_AI',via:'FIRECRAWL_ALEXANDRIA',rightsRef:'core/rights/fiscal-display.json',basis:'LATEST_CLOSE_UNADJUSTED_AT_FETCH',closeOnly:true,evaluatedAt:now,dates:all};}
export const isFiscalCloseSource=s=>s?.listings?.[0]?.discoverChart?.quoteBasis?.kind==='FISCAL_CLOSE';
export const FISCAL_SOURCE_HOLD='FISCAL_CLOSE_SOURCE';

export function planRefresh(catalog,now,{exclude=new Set()}={}){
 const today=new Date(now).toISOString().slice(0,10);
 const operations=catalog.securities.filter(s=>!exclude.has(s.securityId)&&!isFiscalCloseSource(s)).map(s=>{const l=s.listings[0];return {securityId:s.securityId,listing:{securityId:s.securityId,listingId:l.listingId,providerTicker:l.providerSymbol,mic:l.mic,currency:l.currency,isin:s.isin??null},from:l.discoverChart.lastDate,to:today};});
 if(operations.some(o=>o.from>o.to))throw Error('FUTURE_PUBLISHED_SESSION');
 const estimate=estimateEuropeBatch(operations.map(o=>({endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:1,attempts:1})));
 const worstCase=estimateEuropeBatch(operations.map(o=>({endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:REFRESH_LIMITS.maxPagesPerListing,attempts:1})));
 const fiscalSource=catalog.securities.filter(isFiscalCloseSource).length;
 // excluded: nur bekannte Fehlsymbole und Delistings; Fiscal-Titel zaehlen getrennt (fiscalSource).
 return {operations,today,estimate:{listings:catalog.securities.length,excluded:catalog.securities.length-operations.length-fiscalSource,fiscalSource,requests:estimate.requests,credits:estimate.credits,worstCaseRequests:worstCase.requests,worstCaseCredits:worstCase.credits,semantics:estimate.semantics}};
}

/** Billing as reported by the provider per response (header names observed in
 * diagnostics run 41661792038): x-increment-usage = credits charged,
 * x-quota-limit / x-quota-remaining = monthly plan and remainder. */
export function usageLedger(){
 const u={responses:0,responsesWithUsage:0,billedCredits:0,quotaLimit:null,quotaRemaining:null,observedAt:null};
 const num=v=>v===undefined||v===null||v===''?null:Number.isFinite(Number(v))?Number(v):null;
 return {
  record(headers={},at=null){u.responses++;const inc=num(headers['x-increment-usage']),lim=num(headers['x-quota-limit']),rem=num(headers['x-quota-remaining']);
   if(inc!==null){u.responsesWithUsage++;u.billedCredits+=inc;}
   if(lim!==null)u.quotaLimit=lim;
   if(rem!==null&&(u.quotaRemaining===null||rem<u.quotaRemaining)){u.quotaRemaining=rem;u.observedAt=at;}},
  get quotaRemaining(){return u.quotaRemaining;},
  summary(){return {actualBilledCredits:u.responses>0&&u.responsesWithUsage===u.responses?u.billedCredits:'UNKNOWN',quota:{limit:u.quotaLimit,remaining:u.quotaRemaining,observedAt:u.observedAt,responses:u.responses,responsesWithUsageHeader:u.responsesWithUsage,source:'MARKETSTACK_RESPONSE_HEADERS'}};}
 };
}

/** Decision for a scheduled run, made from committed data and the rule
 * calendar only (no provider request). Skips non-session days, runs before
 * the close, a second run after an already completed refresh of the day, and
 * runs the last observed quota of the same month cannot afford. */
export function scheduleDecision({manifest,catalog,now,plannedCredits,minRemaining=QUOTA_POLICY.minRemaining}){
 const at=new Date(now).toISOString(),today=at.slice(0,10),mics=[...new Set(catalog.securities.map(s=>s.listings[0].mic))].sort();
 const sessions=mics.map(mic=>[mic,Calendar.sessions(mic,today,today)[0]||null]).filter(([,x])=>x);
 const base={today,now:at,sessionMics:sessions.map(([m])=>m),closedMics:mics.filter(m=>!sessions.some(([x])=>x===m)),plannedCredits,minRemaining};
 if(!sessions.length)return {...base,run:false,reason:'NO_EUROPE_SESSION_TODAY'};
 const lastClose=sessions.map(([,x])=>x.close).sort().at(-1);
 if(Date.parse(at)<Date.parse(lastClose))return {...base,run:false,reason:'BEFORE_LAST_EUROPE_CLOSE',lastClose};
 const prev=manifest.refresh;
 if(prev?.evaluatedAt&&Date.parse(prev.evaluatedAt)>=Date.parse(lastClose))return {...base,run:false,reason:'ALREADY_REFRESHED_AFTER_TODAYS_CLOSE',lastClose,previousRefresh:prev.evaluatedAt};
 const q=prev?.quota;
 if(q&&Number.isFinite(q.remaining)&&typeof q.observedAt==='string'&&q.observedAt.slice(0,7)===today.slice(0,7)&&q.remaining-plannedCredits<minRemaining)return {...base,run:false,reason:'QUOTA_RESERVE_FROM_LAST_RUN',lastClose,lastObservedQuota:q};
 return {...base,run:true,reason:'EUROPE_SESSION_CLOSED',lastClose,lastObservedQuota:q??null};
}

/** Authenticated collection; RAW bytes and the credit ledger stay private. */
/** Bounded provider collection. `deadline` (epoch ms, optional): once passed,
 * no further operation is started; the rest end as TIME_BUDGET_REACHED (not
 * attempted, no credit, no retry) so that the caller can still publish what
 * was collected. `onProgress` receives counts only (never provider data). */
export async function collect({operations,apiKey,fetchImpl,privateDir,maxCredits,sleep,minRemaining=QUOTA_POLICY.minRemaining,maxPages=REFRESH_LIMITS.maxPagesPerListing,runId='europe-discover-refresh',deadline=null,clock=Date.now,onProgress=null,hardCap=REFRESH_LIMITS.hardCap}){
 if(!apiKey||typeof apiKey!=='string')throw Error('MARKETSTACK_API_KEY_NOT_CONFIGURED');
 const out=privateRoot(privateDir);if(existsSync(join(out,'credits.json')))throw Error('REFRESH_RUN_REENTRY_REFUSED');
 mkdirSync(join(out,'raw'),{recursive:true,mode:0o700});
 const budget=createEuropeBudget(join(out,'credits.json'),{maxCredits,targetCredits:maxCredits,hardCap,runId});
 let sequence=0,current=[];const usage=usageLedger();
 const api=createAuditAdapter({apiKey,fetchImpl,sleep,sharedBudget:budget,maxCredits,maxRequests:hardCap,maxRetries:0,timeoutMs:90000,cacheTtlMs:0,minIntervalMs:fetchImpl?0:250,onResponse:async response=>{
  usage.record(response.usageHeaders,response.retrievedAt);
  const id='r'+String(++sequence).padStart(5,'0'),bytes=Buffer.from(response.rawText);
  writeFileSync(join(out,'raw',id+'.json.gz'),gzipSync(bytes),{flag:'wx',mode:0o600});
  const meta={id,sha256:sha(bytes),status:response.status,endpoint:response.endpoint,params:response.params,host:response.host,apiVersion:response.apiVersion,retrievedAt:response.retrievedAt};
  writeFileSync(join(out,'raw',id+'.meta.json'),JSON.stringify(meta)+'\n',{flag:'wx',mode:0o600});current.push({meta,body:response.body});}});
 const results=new Map();let terminal=null,remainingOps=operations.length;const FATAL=['authError','quotaExceeded','budgetExceeded','EUROPE_RUN_BUDGET_EXCEEDED','budgetReservationFailed','accountingPersistenceFailed','responsePersistenceFailed','notConfigured','entitlementRestricted'];
 // One bounded retry pass for transient provider failures (each retry is
 // reserved against the same credit cap; fatal account errors stop the run;
 // a deterministic 422 no_valid_symbols_provided is not retried).
 let pending=operations,timeBudgetHit=false;const total=operations.length;
 const report=()=>{if(!onProgress)return;const st=budget.status(),v=[...results.values()];onProgress({done:results.size,total,ok:v.filter(x=>x.ok).length,failed:v.filter(x=>!x.ok&&!x.notAttempted).length,notAttempted:v.filter(x=>x.notAttempted).length,requests:st.requests,reservedCredits:st.estimatedCredits,quotaRemaining:usage.quotaRemaining});};
 for(let pass=0;pass<=REFRESH_LIMITS.retryPasses&&pending.length&&!terminal&&!timeBudgetHit;pass++){
 if(pass&&sleep)await sleep(5000);else if(pass)await new Promise(r=>setTimeout(r,5000));
 const failed=[];
 for(const op of pending){
  current=[];
  // Live reserve: the remainder reported by the last billed response must
  // cover every request still planned (one credit each) plus the reserve.
  if(!terminal&&usage.quotaRemaining!==null&&usage.quotaRemaining-remainingOps<minRemaining)terminal='QUOTA_RESERVE_REACHED';
  remainingOps--;
  if(terminal){results.set(op.securityId,{ok:false,reason:terminal});continue;}
  if(deadline!==null&&clock()>=deadline){timeBudgetHit=true;results.set(op.securityId,{ok:false,reason:TIME_BUDGET_REASON,notAttempted:true});report();continue;}
  const res=await api.getHistoricalEOD(op.listing,{from:op.from,to:op.to,limit:1000,maxPages});
  if(!res.ok){const reason=(res.reason||'REQUEST_FAILED')+(res.providerErrorType?':'+res.providerErrorType:'')+(res.status?':HTTP'+res.status:'');if(FATAL.includes(res.reason))terminal=res.reason;else if(res.providerErrorType!==KNOWN_INVALID_POLICY.providerErrorType)failed.push(op);results.set(op.securityId,{ok:false,reason,attempts:pass+1});report();continue;}
  // Bind every normalized observation to the first raw page carrying the same
  // row (one hash per row and one of the whole series; was quadratic in the
  // history length: ~85 s per 4,200-row history, run 50615258474).
  const responses=current.map(c=>c.meta),normalizedSha256=hash(res.data),pageOf=new Map();
  for(const c of current)if(Array.isArray(c.body?.data))for(const r of c.body.data){const k=hash(r);if(!pageOf.has(k))pageOf.set(k,c);}
  const observations=res.data.map(o=>{const page=pageOf.get(hash(o.raw));if(!page)throw Error('RAW_NORMALIZED_OBSERVATION_BINDING');return {...o,provenance:{rawResponseId:page.meta.id,rawSha256:page.meta.sha256,normalizedSha256,responses}};});
  results.set(op.securityId,{ok:true,complete:res.complete===true,observations,responses,attempts:pass+1});report();
 }
 pending=failed;remainingOps=failed.length;
 }
 const status=budget.status();budget.close();
 const summary={requests:status.requests,reservedCredits:status.estimatedCredits,...usage.summary(),minQuotaRemaining:minRemaining,terminalReason:terminal,responses:sequence,...(timeBudgetHit?{timeBudgetReached:true}:{})};
 writeFileSync(join(out,'summary.json'),JSON.stringify(summary)+'\n',{mode:0o600});
 return {results,summary};
}

export function micCalendar(mic,from,to){return {verified:true,mic,source:Calendar.VERSION+' '+mic,sourceSha256:CALENDAR_SOURCE_SHA256,sessions:Calendar.sessions(mic,from,to)};}

/** Display window exactly as scripts/discover/rematerialize-europe-continuity.mjs builds it. */
export function displayWindow(points,segments,calendar,mic,proof,identitySha){
 const original=assessContinuity({points,segments,calendar,mic}),window=safeDisplayWindow(points,original),segs=safeSegments(window.points,original),q=assessContinuity({points:window.points,segments:segs,calendar,mic});
 return {version:'vu-discover-display-window-2',sourcePointsSha256:proof.pointsSha256,sourceSegmentsSha256:proof.segmentsSha256,calendarSha256:calendar.sourceSha256,identityQuarantineDatesSha256:identitySha,safeHistoryStart:window.safeHistoryStart,truncated:window.truncated,reasonCodes:window.reasons,visualQualityStatus:q.visualQualityStatus,originalVisualQualityStatus:original.visualQualityStatus,longestMissingGapSessions:q.longestMissingGapSessions,missingRatio:q.missingRatio,segmentStartDates:segs.map(g=>g[0][0]),displaySegmentsSha256:hash(segs),chartStatus:visualStatus(q),_window:window,_segments:segs,_q:q};
}
export const publicWindow=w=>Object.fromEntries(Object.entries(w).filter(([k])=>!k.startsWith('_')));
export const comparable=w=>{const {calendarSha256,...rest}=publicWindow(w);return JSON.stringify(Object.keys(rest).sort().map(k=>[k,rest[k]]));};

/** Long-history windows cannot be recomputed without the private historical
 * calendar, so the previous assessment is extended by the appended tail only.
 * A previously limited or blocked status never improves by extension. */
function extendWindow(old,points,tail,calendar,proof,identitySha){
 const visible=points.filter(p=>p[0]>=old.safeHistoryStart),oldVisible=visible.filter(p=>p[0]<=tail.previousLast),obs=oldVisible.length;
 const oldMissing=Math.round(old.missingRatio*obs/(1-old.missingRatio));
 if(oldMissing/(obs+oldMissing)!==old.missingRatio)throw Error('PREVIOUS_WINDOW_NOT_DECOMPOSABLE');
 const missing=oldMissing+tail.missingSessions,ratio=missing/(visible.length+missing),starts=[...old.segmentStartDates,...tail.majorGapStarts];
 const segs=[];for(const p of visible){if(!segs.length||starts.includes(p[0])&&p[0]!==visible[0][0])segs.push([]);segs.at(-1).push(p);}
 if(segs[0][0][0]!==starts[0])throw Error('DISPLAY_SEGMENT_START_MISMATCH');
 const degrade=s=>s==='BROKEN'?'BROKEN':s==='MAJOR_GAPS'||tail.majorGapStarts.length||ratio>CONTINUITY.maximumMinorMissingRatio?'MAJOR_GAPS':s==='MINOR_GAPS'||missing?'MINOR_GAPS':'CLEAN';
 const chartStatus=old.chartStatus==='CHART_READY'&&!tail.majorGapStarts.length&&ratio<=CONTINUITY.readyMissingRatio?'CHART_READY':old.chartStatus==='CHART_BLOCKED'?'CHART_BLOCKED':'CHART_LIMITED';
 return {...old,sourcePointsSha256:proof.pointsSha256,sourceSegmentsSha256:proof.segmentsSha256,calendarSha256:calendar.sourceSha256,identityQuarantineDatesSha256:identitySha,visualQualityStatus:degrade(old.visualQualityStatus),originalVisualQualityStatus:degrade(old.originalVisualQualityStatus),longestMissingGapSessions:Math.max(old.longestMissingGapSessions,tail.longestGap),missingRatio:ratio,segmentStartDates:segs.map(g=>g[0][0]),displaySegmentsSha256:hash(segs),chartStatus};
}

/** Gap fill (scripts/firecrawl/europe-close-fill.mjs): the 1Y file names its
 * filled days in provenance.fill.dates; when the window slides, only the days
 * still inside it stay listed. */
/* Marketstack-Ersatzplatz (scripts/marketstack/europe-gap-venue-fill.mjs): fill.marketstack.byVenue nennt je Platz
 * die gefuellten Tage, provenance.noTrade die Tage ohne Handel an jedem geprueften Platz (keine Punkte); beide
 * gleiten mit dem Fenster (noTrade: Tage ab dem ersten Punkt). */
export function fillWindow(provenance,points){
 if(!provenance)return provenance;
 const keep=new Set(points.map(p=>p[0])),first=points.length?points[0][0]:null;let out=provenance;
 if(out.fill&&Array.isArray(out.fill.dates)){
  const fill={...out.fill,dates:out.fill.dates.filter(d=>keep.has(d))};
  if(fill.marketstack&&fill.marketstack.byVenue)fill.marketstack={...fill.marketstack,byVenue:Object.fromEntries(Object.entries(fill.marketstack.byVenue).map(([k,v])=>[k,(v||[]).filter(d=>keep.has(d))]).filter(([,v])=>v.length))};
  out={...out,fill};
 }
 if(out.noTrade&&Array.isArray(out.noTrade.dates)&&first)out={...out,noTrade:{...out.noTrade,dates:out.noTrade.dates.filter(d=>d>=first)}};
 // Fiscal-Tageskurse (scripts/firecrawl/europe-fiscal-daily.mjs): Herkunft je Tag, im 1Y-Fenster nur die enthaltenen Tage.
 if(out.closeSource&&Array.isArray(out.closeSource.dates))out={...out,closeSource:{...out.closeSource,dates:out.closeSource.dates.filter(d=>keep.has(d))}};
 return out;
}

/** Pure merge step: baseline + authenticated tail -> next projection (no I/O). */
export function mergeRefresh({baseline,results,now,runSummary}){
 const today=new Date(now).toISOString().slice(0,10),catalog=structuredClone(baseline.catalog);
 // Every run re-evaluates every security from scratch: a previous block is
 // neither inherited nor lifted without passing the unchanged gates again.
 for(const s of catalog.securities)for(const l of s.listings)delete l.discoverPublication;
 const window=Calendar.publicationWindow(catalog.securities.map(s=>s.listings[0].discoverChart.lastDate),today);
 const historyFrom=shift(yearBefore(catalog.securities.map(s=>s.listings[0].discoverChart.lastDate).sort()[0]),-10);
 const calendars={},full={};
 for(const s of catalog.securities){const mic=s.listings[0].mic;if(!calendars[mic]){calendars[mic]=micCalendar(mic,window.coverageFrom,window.coverageTo);full[mic]=micCalendar(mic,historyFrom,window.coverageTo);}}
 // Gate: the rule calendar must reproduce every published 1Y display window.
 for(const s of catalog.securities){const l=s.listings[0],old=l.discoverDisplay.ranges['1Y'],se=baseline.series.get(s.securityId);
  const again=displayWindow(se.points,se.segments,full[l.mic],l.mic,l.discoverChart,old.identityQuarantineDatesSha256);
  if(old.identityQuarantineDatesSha256!==hash([])&&again.chartStatus==='CHART_READY'&&old.chartStatus!=='CHART_READY')again.chartStatus='CHART_LIMITED';
  if(comparable(again)!==comparable(old))throw Error('RULE_CALENDAR_DOES_NOT_REPRODUCE_BASELINE:'+s.securityId);
  // Gate: the long window must be decomposable into observations and sessions.
  const max=l.discoverDisplay.ranges.MAX,lp=baseline.long.get(s.securityId).points.filter(p=>p[0]>=max.safeHistoryStart),segs=[];
  for(const p of lp){if(!segs.length||max.segmentStartDates.includes(p[0])&&p[0]!==lp[0][0])segs.push([]);segs.at(-1).push(p);}
  if(hash(segs)!==max.displaySegmentsSha256)throw Error('LONG_DISPLAY_WINDOW_NOT_REPRODUCIBLE:'+s.securityId);}
 const files={series:new Map(),long:new Map()},rows=[],reaccepted=[];
 const heldBefore=new Map((Array.isArray(baseline.manifest.refresh?.held)?baseline.manifest.refresh.held:[]).map(h=>[h.securityId,h]));
 for(const s of catalog.securities){
  const l=s.listings[0],base=l.discoverChart,maxOld=base.ranges.MAX,long=baseline.long.get(s.securityId),one=baseline.series.get(s.securityId),r=results.get(s.securityId),cal=full[l.mic];
  const before={securityId:s.securityId,name:s.name,ticker:l.ticker,mic:l.mic,currency:l.currency,lastDate:base.lastDate,lastClose:one.points.at(-1)[1],observations1Y:one.points.length};
  let hold=null,tail=[],evaluated=null,criticalIssues=[],truncatedBefore=null;const prevHeld=heldBefore.get(s.securityId),conflicts=[],accepted=[];
  if(r?.fiscalSource)hold=FISCAL_SOURCE_HOLD;
  else if(r?.delisted)hold=Isolation.DELISTED.reasonCode;
  else if(!r?.ok)hold='PROVIDER_REQUEST_FAILED:'+(r?.reason||'MISSING');
  else if(!r.complete)hold='PROVIDER_PAGINATION_INCOMPLETE';
  if(!hold){
   const listing={...l,listingKey:l.listingId,securityId:s.securityId,companyId:s.companyId,isin:s.isin,quoteUnit:base.quoteUnit,quoteBasis:base.quoteBasis,...(r.fiscalDaily?{closeSourceVariant:'FISCAL_DAILY'}:{})};
   let overlap=r.observations.filter(o=>o.normalized.tradingDate===base.lastDate);
   // Stammt der letzte veroeffentlichte Schluss aus Fiscal (provenance.closeSource), vergleicht Marketstack mit Toleranz:
   // zwei Quellen runden verschieden. Innerhalb der Toleranz bleibt der veroeffentlichte Schluss (kein Halt, kein Sprung).
   if(FISCAL_DAILY_TOLERANCE&&long.provenance?.closeSource?.dates?.includes(base.lastDate))overlap=overlap.filter(o=>Math.abs(Number(o.raw.close)/one.points.at(-1)[1]-1)>FISCAL_DAILY_TOLERANCE);
   if(overlap.some(o=>Number(o.raw.close)!==one.points.at(-1)[1])){
    // A single revised provider close for the last published date can be
    // re-accepted (REACCEPT_POLICY); several different closes never.
    const closes=[...new Set(overlap.map(o=>Number(o.raw.close)))],ev=closes.length===1?{kind:'OVERLAP_CLOSE_CONFLICT',date:base.lastDate,publishedClose:one.points.at(-1)[1],providerClose:closes[0]}:null,acc=reacceptance(prevHeld,ev,now);
    if(ev)conflicts.push(ev);
    if(acc)accepted.push(acc);else hold='OVERLAP_CLOSE_CONFLICT';
   }
   if(!hold){
    const newer=r.observations.filter(o=>o.normalized.tradingDate>base.lastDate);
    evaluated=evaluateCloseChart({listing,observations:newer,calendar:cal,now,excludedQuarantineDates:[]});
    if(evaluated.criticalIssues.length){
     // An unexplained break is never repaired or joined: only the verified
     // observations before the first critical date may be appended; the
     // break and everything after it stay unpublished.
     criticalIssues=evaluated.criticalIssues.map(i=>({code:i.code,date:i.date,previousDate:i.previousDate,ratio:i.ratio}));
     const cut=criticalIssues.map(i=>i.date).filter(Boolean).sort()[0];
     const before=cut?newer.filter(o=>o.normalized.tradingDate<cut):[];
     evaluated=before.length?evaluateCloseChart({listing,observations:before,calendar:cal,now,excludedQuarantineDates:[]}):null;
     if(!evaluated||evaluated.criticalIssues.length||!evaluated.points.length)hold='TAIL_CRITICAL_CLOSE_ISSUE';
     else{tail=evaluated.points;truncatedBefore=cut;}
    }
    else tail=evaluated.points;
    const first=tail[0];if(!hold&&first){const ratio=first[1]/long.points.at(-1)[1];if(ratio>=2||ratio<=0.5){
     const ev={kind:'UNEXPLAINED_CLOSE_DISCONTINUITY_AT_JOIN',date:first[0],publishedClose:long.points.at(-1)[1],providerClose:first[1]},acc=reacceptance(prevHeld,ev,now);
     conflicts.push(ev);if(acc)accepted.push(acc);else hold='UNEXPLAINED_CLOSE_DISCONTINUITY_AT_JOIN';}}
   }
  }
  if(!hold&&!tail.length)hold='NO_NEW_COMPLETED_SESSION';
  // Ohne neue Sitzung (z. B. Lauf am Wochenende) bleibt die Schlussreihe unverändert; die geprüfte Überlappung (Schluss gleich dem
  // veröffentlichten) darf aber ihre Tageswerte nachtragen. Nur das Feld ohlc ändert sich, points und segments bleiben byte-gleich.
  if(hold==='NO_NEW_COMPLETED_SESSION'){const o=ohlcRows({previous:one.ohlc,points:one.points,observations:r.observations,fillDates:one.provenance?.fill?.dates});
   if(o&&JSON.stringify(o)!==JSON.stringify(one.ohlc??null)){const {ohlc:_prev,...rest}=one;files.series.set(s.securityId,{...rest,ohlc:o});}}
  // Session continuity of the appended tail on the exact-MIC schedule.
  let tailInfo=null;
  if(!hold){
   const idx=new Map(cal.sessions.map((x,i)=>[x.date,i])),seq=[long.points.at(-1),...tail];let missingSessions=0,longestGap=0,majorGapStarts=[],breakBefore=[];
   if(!idx.has(long.points.at(-1)[0]))hold='PREVIOUS_LAST_SESSION_NOT_IN_CALENDAR';
   else for(let i=1;i<seq.length;i++){const g=idx.get(seq[i][0])-idx.get(seq[i-1][0])-1;if(g>0){missingSessions+=g;longestGap=Math.max(longestGap,g);breakBefore.push(seq[i][0]);if(g>CONTINUITY.maximumSmallGapSessions)majorGapStarts.push(seq[i][0]);}}
   // A re-accepted conflict is never joined: the new closes start a new segment.
   if(accepted.length&&tail.length){const d=tail[0][0];if(!breakBefore.includes(d))breakBefore.unshift(d);if(!majorGapStarts.includes(d))majorGapStarts.unshift(d);}
   tailInfo={previousLast:long.points.at(-1)[0],missingSessions,longestGap,majorGapStarts,breakBefore};
  }
  if(hold){
   // Unchanged prices; only the schedule binding moves to the rule calendar so
   // the unchanged freshness gate can evaluate (and block) the stale listing.
   const bind=p=>{p.calendarMigration={previousSha256:p.calendarSourceSha256,sourceSha256:CALENDAR_SOURCE_SHA256,kind:'RULE_CALENDAR_REPRODUCES_PREVIOUS_SCHEDULE'};p.calendarSource=cal.source;p.calendarSourceSha256=CALENDAR_SOURCE_SHA256;};
   bind(base);Object.values(base.ranges).forEach(bind);Object.values(l.discoverDisplay.ranges).forEach(w=>{w.calendarSha256=CALENDAR_SOURCE_SHA256;});
   // A Fiscal-sourced listing is not requested here and not held: only its schedule binding moves (prices unchanged).
   if(r?.fiscalSource){rows.push({before,after:{...before,status:'OTHER_SOURCE',reason:hold}});continue;}
   const evidence=carryEvidence(prevHeld,conflicts,now);
   rows.push({before,after:{...before,status:'HELD',reason:hold,providerAttempts:r?.attempts??0,criticalIssues,...(evidence.length?{evidence}:{})}});continue;
  }
  // MAX: append real observations; a missing session starts a new segment
  // exactly as the Close evaluator does.
  const points=[...long.points,...tail],segments=structuredClone(long.segments);
  for(const p of tail){if(tailInfo.breakBefore.includes(p[0]))segments.push([]);segments.at(-1).push(p);}
  const rawHashes=[...new Set(r.responses.map(x=>x.sha256))].sort(),rejected=evaluated.rejectedObservations.filter(x=>!(x.date===today&&x.reasonCodes.every(c=>c==='NON_SESSION_OR_UNCOMPLETED_DATE'))),limited=tailInfo.missingSessions>0||rejected.length>0;
  const maxProof={...maxOld,pointsSha256:hash(points),segmentsSha256:hash(segments),lastDate:points.at(-1)[0],observationCount:points.length,spanDays:(Date.parse(points.at(-1)[0])-Date.parse(points[0][0]))/DAY,chartStatus:limited&&maxOld.chartStatus==='CHART_READY'?'CHART_LIMITED':maxOld.chartStatus,
   calendarSource:cal.source,calendarSourceSha256:CALENDAR_SOURCE_SHA256,evaluatedAt:now,sourceEvaluatedAt:now,sourceInputSha256:hash({previous:maxOld.sourceInputSha256,refresh:evaluated.sourceInputSha256}),
   calendarMigration:{previousSha256:maxOld.calendarSourceSha256,sourceSha256:CALENDAR_SOURCE_SHA256,kind:'RULE_CALENDAR_REPRODUCES_PREVIOUS_SCHEDULE'},
   refresh:{kind:'APPEND_ONLY_AUTHENTICATED_CLOSE',previousLastDate:tailInfo.previousLast,appended:tail.length,missingSessions:tailInfo.missingSessions,rejected:rejected.length,...(truncatedBefore?{unpublishedFrom:truncatedBefore,reason:'UNEXPLAINED_CLOSE_DISCONTINUITY'}:{}),...(accepted.length?{reacceptance:accepted}:{}),...(r.fiscalDaily?{source:'FISCAL_DAILY'}:{})}};
  maxProof.status=maxProof.chartStatus;
  maxProof.evidenceRef={verified:true,sha256:hash({previous:maxOld.evidenceRef.sha256,rawResponseSha256:rawHashes,sourceInputSha256:maxProof.sourceInputSha256,pointsSha256:maxProof.pointsSha256,segmentsSha256:maxProof.segmentsSha256,calendarSha256:CALENDAR_SOURCE_SHA256,immutableExclusionsSha256:maxProof.immutableExclusionsSha256})};
  delete maxProof.calendarProof;delete maxProof.sessionEvaluation;
  // 1Y: the trailing year of the same real observations.
  const cut=yearBefore(maxProof.lastDate),shortPoints=points.filter(p=>p[0]>cut),shortSegments=segments.map(g=>g.filter(p=>p[0]>cut)).filter(g=>g.length);
  const shortProof={...maxProof,firstDate:shortPoints[0][0],observationCount:shortPoints.length,spanDays:(Date.parse(maxProof.lastDate)-Date.parse(shortPoints[0][0]))/DAY,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments),chartStatus:base.chartStatus==='CHART_READY'&&!limited?'CHART_READY':'CHART_LIMITED',
   evidenceRef:{verified:true,sha256:hash({parent:maxProof.evidenceRef.sha256,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments)})}};
  shortProof.status=shortProof.chartStatus;
  const ranges={};for(const k of Object.keys(base.ranges)){const {refresh:_r,calendarMigration:_c,...copy}=maxProof;ranges[k]=k==='MAX'?{...maxProof}:copy;}
  Object.keys(base).forEach(k=>delete base[k]);Object.assign(base,shortProof,{ranges});
  l.latest={date:maxProof.lastDate,status:l.latest.status};l.history={...l.history,observations:shortPoints.length};
  // Display windows: 1Y recomputed on the reproduced rule calendar, long
  // windows extended by the tail only.
  const oldDisplay=l.discoverDisplay.ranges,identitySha=oldDisplay['1Y'].identityQuarantineDatesSha256,policies={};
  const w1=displayWindow(shortPoints,shortSegments,cal,l.mic,shortProof,identitySha);
  if(identitySha!==hash([])&&w1.chartStatus==='CHART_READY'&&oldDisplay['1Y'].chartStatus!=='CHART_READY')w1.chartStatus='CHART_LIMITED';
  policies['1Y']=publicWindow(w1);
  const wMax=extendWindow(oldDisplay.MAX,points,tailInfo,cal,maxProof,identitySha);
  for(const k of Object.keys(oldDisplay))if(k!=='1Y')policies[k]=wMax;
  l.discoverDisplay={...l.discoverDisplay,ranges:policies};
  const card={symbol:l.ticker,companyName:s.name,securityId:s.securityId,companyId:s.companyId,listingId:l.listingId,region:'EUROPE',currency:l.currency,asOf:l.latest.date,price:{value:w1._window.points.at(-1)[1]},priceSeries:{points:w1._window.points},visualQualityStatus:w1._q.visualQualityStatus,logoQuality:s.logo?.status==='LOGO_SUSPECT'?'LOGO_FALLBACK':s.logo?.status,performanceComparable:w1._segments.length===1,cardFundamentals:s.cardFundamentals};
  if(s.homeCardQuality)s.homeCardQuality=Home.homeCardQuality(card);
  // Fiscal-Tageskurse: Herkunft der angehaengten Tage in provenance.closeSource (lange Reihe und 1Y-Fenster).
  const fdDates=r.fiscalDaily?tail.map(p=>p[0]):[],longProvenance=fdDates.length?{...long.provenance,closeSource:FISCAL_DAILY_PROVENANCE(long.provenance?.closeSource,fdDates,now,null)}:long.provenance;
  const shortProvenance=fillWindow(fdDates.length?{...one.provenance,closeSource:longProvenance.closeSource}:one.provenance,shortPoints),ohlc=ohlcRows({previous:one.ohlc,points:shortPoints,observations:r.observations,fillDates:shortProvenance?.fill?.dates});
  const {ohlc:_oldOhlc,...oneRest}=one;
  files.series.set(s.securityId,{...oneRest,points:shortPoints,segments:shortSegments,provenance:{...shortProvenance,evidenceRef:shortProof.evidenceRef.sha256,sourceInputSha256:shortProof.sourceInputSha256},...(ohlc?{ohlc}:{})});
  files.long.set(s.securityId,{...long,points,segments,provenance:{...longProvenance,evidenceRef:maxProof.evidenceRef.sha256,sourceInputSha256:maxProof.sourceInputSha256}});
  rows.push({before,after:{securityId:s.securityId,lastDate:maxProof.lastDate,lastClose:points.at(-1)[1],observations1Y:shortPoints.length,appended:tail.length,missingSessions:tailInfo.missingSessions,rejected:rejected.length,rawResponseSha256:rawHashes,evidenceRef:maxProof.evidenceRef.sha256,unpublishedFrom:truncatedBefore,criticalIssues,providerAttempts:r.attempts,...(r.fiscalDaily?{source:'FISCAL_DAILY'}:{}),...(accepted.length?{reaccepted:accepted}:{}),status:'REFRESHED'}});
  for(const a of accepted)reaccepted.push({securityId:s.securityId,...a});
 }
 const calendar={schema:'europe-exact-mic-display-calendar-1',generatedAt:now,sourceFileSha256:CALENDAR_SOURCE_SHA256,generator:{version:Calendar.VERSION,module:'/core/europe-exchange-calendar.js',window:'DERIVED_FROM_DATA_AND_RUN_DATE'},calendars:{}};
 for(const [mic,c]of Object.entries(calendars))calendar.calendars[mic]={mic,source:c.source,sourceSha256:CALENDAR_SOURCE_SHA256,coverageFrom:window.coverageFrom,coverageTo:window.coverageTo,sessions:c.sessions};
 const projected=Sessions.refreshCatalog(catalog,calendar,{now});
 const held=rows.filter(x=>x.after.status==='HELD'),byId=new Map(rows.map(x=>[x.before.securityId,x]));
 // Per-stock isolation (owner approval 2026-11-03): every security is judged
 // on its own by the unchanged admission gate. A failing security is published
 // as BLOCKED with its reason (identity kept, no chart, no price); every other
 // one must be admitted. More than POLICY.maxBlocked blocked securities abort.
 const blocked=[];
 const delistedIds=new Set((runSummary?.delisted??[]).filter(d=>d.status==='DELISTED').map(d=>d.securityId));
 for(const s of projected.securities){const l=s.listings[0],e=Admission.evaluate(s,l,now);if(e.DISCOVER_ELIGIBLE&&!delistedIds.has(s.securityId))continue;
  const row=byId.get(s.securityId),c=Isolation.classify(row?.after.status==='HELD'?row.after.reason:null,row?.after.criticalIssues,e.discoverReasonCodes);
  blocked.push({securityId:s.securityId,ticker:l.ticker,mic:l.mic,...c,admissionReasons:e.discoverReasonCodes});}
 const ineligible=blocked.map(b=>b.securityId);
 // Pre-excluded known-invalid symbols (not requested in this run) stay BLOCKED
 // but do not count against the limit (Isolation.counted, 09.12.2026).
 const preExcluded=runSummary?.preExcluded??[],delisted=runSummary?.delisted??[],counted=Isolation.counted(blocked,preExcluded,delisted).map(b=>b.securityId);
 let failure=null,publication=null;
 const maxBlocked=Isolation.maxBlockedFor(projected.securities.length);
 if(counted.length>maxBlocked)failure='BLOCKED_SHARE_LIMIT_EXCEEDED:'+counted.length+'>'+maxBlocked+':'+counted.slice(0,5).join(',');
 else{
  publication=Isolation.build(blocked,now,sha,preExcluded,delisted,projected.securities.length);
  const flagged=new Map(publication.blocked.map(b=>[b.securityId,b]));
  for(const s of projected.securities){const b=flagged.get(s.securityId);s.listings[0].discoverPublication=b?{status:'BLOCKED',reasonClass:b.reasonClass,reasonCode:b.reasonCode}:{status:'ADMITTED'};}
  // Re-check with the flags: admitted ones still pass every gate, blocked ones
  // are refused by the gate itself (no chart, no price).
  const wrong=projected.securities.filter(s=>Admission.evaluate(s,s.listings[0],now).DISCOVER_ELIGIBLE===flagged.has(s.securityId)).map(s=>s.securityId);
  if(wrong.length)failure='PUBLICATION_ISOLATION_INCONSISTENT:'+wrong.slice(0,5).join(',');
 }
 return {catalog:projected,calendar,files,rows,held,ineligible,blocked,publication,failure,window,runSummary,reaccepted};
}

/** Emits the merged projection into the producer-owned directory. */
export async function writeRefresh({root,out,baseline,merged,now}){
 const output=resolve(out);if(output.startsWith(resolve(root)+'/')&&output!==resolve(root,'discover/data/europe'))throw Error('OWNED_OUTPUT_PATH_REQUIRED');
 const manifest=structuredClone(baseline.manifest);
 async function emit(name,data){const bytes=JSON.stringify(data)+'\n';if(bytes.includes('/workspace/')||bytes.includes('access_key')||bytes.includes('evidenceRoot')||bytes.includes('normalizedPath')||bytes.includes('rawResponseId'))throw Error('PRIVATE_EVIDENCE_DISCLOSURE');const path=join(output,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes);return{url:'/discover/data/europe/'+name,sha256:sha(bytes),bytes:Buffer.byteLength(bytes)};}
 for(const [id,data]of merged.files.series)manifest.series[id]=await emit('series/'+id+'.json',data);
 for(const [id,data]of merged.files.long){const b=await emit('series-long/'+id+'.json',data);for(const k of Object.keys(manifest.history[id]))manifest.history[id][k]=b;}
 manifest.catalog=await emit('catalog.json',merged.catalog);manifest.calendar=await emit('calendar.json',merged.calendar);
 manifest.generatedAt=now;
 manifest.publication=merged.publication;
 manifest.refresh={kind:'APPEND_ONLY_AUTHENTICATED_CLOSE',evaluatedAt:now,provider:'MARKETSTACK',requests:merged.runSummary.requests,reservedCredits:merged.runSummary.reservedCredits,actualBilledCredits:merged.runSummary.actualBilledCredits??'UNKNOWN',quota:merged.runSummary.quota??null,refreshed:merged.rows.filter(r=>r.after.status==='REFRESHED').length,held:merged.held.map(h=>({securityId:h.before.securityId,reason:h.after.reason,...(h.after.evidence?{evidence:h.after.evidence}:{})})),reaccepted:merged.reaccepted??[],delisted:merged.runSummary.delisted??[],calendarSha256:CALENDAR_SOURCE_SHA256,calendarWindow:merged.window,schedule:merged.runSummary.scheduled===true,preExcluded:merged.runSummary.preExcluded??[],knownInvalidReprobe:merged.runSummary.reprobeKnownInvalid===true,
  ...(merged.runSummary.fiscalDaily?{fiscalDaily:merged.runSummary.fiscalDaily}:{})};
 // Fiscal-Tageskurse: Credits je Monat (harter Monatsdeckel) und die letzten Laeufe, nur Zaehlungen.
 if(merged.runSummary.fiscalDaily)manifest.fiscalDaily=merged.runSummary.fiscalDailyBlock;
 Isolation.verify(manifest,merged.catalog,sha);
 await emit('manifest.json',manifest);return manifest;
}

export async function refreshPublication({root=process.cwd(),out,privateDir,now=new Date().toISOString(),apiKey=process.env.MARKETSTACK_API_KEY,fetchImpl,maxCredits=REFRESH_LIMITS.defaultMaxCredits,dryRun=false,reportPath,sleep,scheduled=false,minQuotaRemaining=QUOTA_POLICY.minRemaining,reprobeKnownInvalid=false,baselineDir,delistingNoticesPath=join(root,DELISTING_NOTICES),fiscalDaily=false,fiscalCall=null,fiscalConfig=null,clock=Date.now}={}){
 if(!out)throw Error('EXPLICIT_OUTPUT_REQUIRED');
 maxCredits=Number(maxCredits);if(!Number.isSafeInteger(maxCredits)||maxCredits<1||maxCredits>REFRESH_LIMITS.hardCap)throw Error('INVALID_CREDIT_CAP');
 // baselineDir: tests chain runs over a copied publication (default: the committed one).
 const baseline=await loadBaseline(root,baselineDir??join(root,'discover/data/europe'));
 // Known-invalid symbols are not requested unless a re-probe is asked for
 // explicitly (manual dispatch only); they stay BLOCKED with their reason.
 const known=reprobeKnownInvalid===true?[]:knownInvalidSymbols(baseline.manifest,baseline.catalog);
 // Delisted securities (official notice plus no close) are not requested.
 const delisted=europeDelistings(delistingNoticesPath?JSON.parse(await readFile(delistingNoticesPath,'utf8')):null,baseline.catalog,now),gone=delisted.filter(d=>d.status==='DELISTED');
 const plan=planRefresh(baseline.catalog,now,{exclude:new Set([...known.map(k=>k.securityId),...gone.map(d=>d.securityId)])});
 if(plan.estimate.credits>maxCredits)throw Error('PLANNED_REQUESTS_EXCEED_CREDIT_CAP');
 minQuotaRemaining=Number(minQuotaRemaining);if(!Number.isSafeInteger(minQuotaRemaining)||minQuotaRemaining<0)throw Error('INVALID_QUOTA_RESERVE');
 // A scheduled run re-checks the schedule decision itself (defence in depth:
 // the workflow preflight is not the only guard against a request).
 const decision=scheduled?scheduleDecision({manifest:baseline.manifest,catalog:baseline.catalog,now,plannedCredits:plan.estimate.credits,minRemaining:minQuotaRemaining}):null;
 if(dryRun||decision&&!decision.run)return {dryRun:dryRun||undefined,skipped:decision&&!decision.run?true:undefined,decision:decision??undefined,plan:plan.estimate,listings:plan.operations.length,preExcluded:known,delisted,reprobeKnownInvalid:reprobeKnownInvalid===true,from:[...new Set(plan.operations.map(o=>o.from))],to:plan.today,requests:0};
 // Fiscal-Tageskurse (scripts/firecrawl/europe-fiscal-daily.mjs): nur mit Schalter "enabled" in core/registry/europe-price-source.json
 // UND --fiscalDaily true (Workflow nach der Guthaben-Vorpruefung). Sonst wird das Modul nicht geladen (heutiges Verhalten).
 // Was Fiscal nicht sauber liefert, geht im selben Lauf an Marketstack (kein Titel geht verloren).
 let fd=null,operations=plan.operations;
 if(fiscalDaily===true||fiscalDaily==='true'){
  const FD=await import('../firecrawl/europe-fiscal-daily.mjs'),config=fiscalConfig??FD.loadConfig(root);
  if(config.fiscalDaily.enabled===true){
   const {readFileSync:rfs,existsSync:ex}=await import('node:fs'),kp=join(root,'scripts/firecrawl/fiscal-company-keys.json'),overrides=ex(kp)?JSON.parse(rfs(kp,'utf8')).keys||{}:{};
   const ledger={budget:config.fiscalDaily.budget.runCap,used:0,calls:0,fatal:null,pauseMs:config.fiscalDaily.pauseMs};
   const call=fiscalCall??await FD.firecrawlCall({pauseMs:config.fiscalDaily.pauseMs});
   fd=await FD.collectFiscalDaily({baseline,operations,config,call,ledger,now,overrides,clock,deadline:clock()+config.fiscalDaily.timeBudgetMinutes*60000,log:m=>console.log(m)});
   const order=new Map(operations.map((o,i)=>[o.securityId,i]));operations=fd.fallbackOps.sort((a,b)=>order.get(a.securityId)-order.get(b.securityId));
   fd.block=FD.manifestBlock(baseline.manifest.fiscalDaily,fd.summary,now);
  }
 }
 const {results,summary:collected}=await collect({operations,apiKey,fetchImpl,privateDir,maxCredits,sleep,minRemaining:minQuotaRemaining}),summary={...collected,scheduled:scheduled===true,preExcluded:known,delisted,reprobeKnownInvalid:reprobeKnownInvalid===true,...(fd?{fiscalDaily:fd.summary,fiscalDailyBlock:fd.block}:{})};
 if(fd)for(const [id,res]of fd.results)results.set(id,res);
 // Pre-excluded listings keep the exact hold reason of their last real request.
 for(const k of known)results.set(k.securityId,{ok:false,reason:KNOWN_INVALID_POLICY.holdReason,attempts:0,preExcluded:true});
 for(const s of baseline.catalog.securities)if(isFiscalCloseSource(s))results.set(s.securityId,{ok:false,reason:FISCAL_SOURCE_HOLD,attempts:0,fiscalSource:true});
 for(const d of gone)results.set(d.securityId,{ok:false,reason:Isolation.DELISTED.reasonCode,attempts:0,delisted:true});
 if(summary.terminalReason){if(reportPath)await writeFile(reportPath,JSON.stringify({plan:plan.estimate,run:summary,failure:'PROVIDER_RUN_STOPPED:'+summary.terminalReason},null,1)+'\n');throw Error('PROVIDER_RUN_STOPPED:'+summary.terminalReason);}
 const merged=mergeRefresh({baseline,results,now,runSummary:summary});
 const report={plan:plan.estimate,run:summary,preExcluded:known,delisted,reaccepted:merged.reaccepted,window:merged.window,refreshed:merged.rows.filter(r=>r.after.status==='REFRESHED').length,held:merged.held.map(h=>({securityId:h.before.securityId,reason:h.after.reason,criticalIssues:h.after.criticalIssues})),ineligible:merged.ineligible,universe:baseline.catalog.securities.length,admitted:baseline.catalog.securities.length-merged.blocked.length,blocked:merged.blocked,countedBlocked:merged.publication?.policy.countedBlocked??null,maxBlocked:Isolation.maxBlockedFor(baseline.catalog.securities.length),failure:merged.failure,rows:merged.rows};
 // Lizenz Fiscal (core/rights/fiscal-display.json): keine Fiscal-Kurse im Actions-Artefakt; Zeilen aus Fiscal ohne Schlusswert.
 if(fd)report.rows=merged.rows.map(r=>fd.results.has(r.before.securityId)?{before:{...r.before,lastClose:undefined},after:{...r.after,lastClose:undefined}}:r);
 if(reportPath)await writeFile(reportPath,JSON.stringify(report,null,1)+'\n');
 if(merged.failure)throw Error(merged.failure);
 await writeRefresh({root,out,baseline,merged,now});
 return {...report,rows:undefined};
}
