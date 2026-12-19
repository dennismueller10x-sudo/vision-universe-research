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
 * is rebuilt for the larger universe (5 % rule as a ratio). */
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {evaluateCloseChart} from './europe-discover-chart-quality.mjs';
import {loadBaseline,collect,micCalendar,displayWindow,publicWindow,usageLedger,QUOTA_POLICY,CALENDAR_SOURCE_SHA256} from './europe-discover-refresh.mjs';
import {MEMBERS_PATH,INDEXES} from './europe-index-members.mjs';
import {estimateEuropeBatch} from './europe-credits.mjs';
const require=createRequire(import.meta.url);
const Sessions=require('../../core/europe-session-proof.js'),Admission=require('../../core/europe-discover-eligibility.js'),Home=require('../../core/discover-universe.js'),Isolation=require('../../core/europe-publication-isolation.js'),Identity=require('../../core/identity.js'),CompanyMaster=require('../../quant/engines/company-master.js'),Ranges=require('../../core/chart-history.js');
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const DAY=86400000,shift=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10),yearBefore=d=>(+d.slice(0,4)-1)+d.slice(4);
export const ADMISSION_POLICY=Object.freeze({version:'europe-discover-admission-1',mic:'XETR',currency:'EUR',historyFrom:'1990-01-01',maxPagesPerListing:12,defaultMaxCredits:400,hardCap:1000,
 localListingRule:'GERMAN_INDEX_MEMBER_LISTED_ON_XETRA',providerAssetTypes:['STOCK','EQUITY','COMMON STOCK']});
const proofKeys='version listingKey securityId companyId listingId isin mic providerSymbol pointsSha256 chartStatus status reasonCodes firstDate lastDate observationCount spanDays currency quoteUnit priceBasis sessionLag freshness evaluatedAt calendarSource calendarSourceSha256 calendarProof sourceInputSha256 immutableExclusionsSha256 criticalIssues annotations quoteBasis'.split(' ');
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
const LONG=['3Y','5Y','10Y'];

/** Display name: the GLEIF legal name in Latin script, else the index name. */
export function displayName(member){const n=member.issuer?.legalName;return typeof n==='string'&&/^[\p{Script=Latin}\p{N}\p{P}\p{Zs}&+]+$/u.test(n)?n:member.name;}

/** Listing coordinates of a member (identity only via core/identity.js). */
export function coordinates(member){
 const symbol=member.xetra.mnemonic+'.DE',canonicalTicker=symbol+'.XETR';
 return {symbol,canonicalTicker,securityId:Identity.securityIdForTicker(canonicalTicker),listingId:'marketstack:XETR:'+symbol,companyId:'LEI:'+member.issuer.lei,instrumentId:CompanyMaster.mintInstrumentId({provider:'marketstack',exchange:'XETR',symbol})};
}

/** Members not yet published, with the reason for every member that cannot be
 * requested at all (no Xetra cash-share line, no issuer, collision). */
export function admissionCandidates(members,catalog,{isins=null,limit=null}={}){
 if(members?.schema!=='vu-europe-index-members-1'||!Array.isArray(members.members)||!members.xetraReference||!/^[a-f0-9]{64}$/.test(members.xetraReference.sha256||''))throw Error('RESOLVED_INDEX_MEMBERS_REQUIRED');
 const published=new Set(catalog.securities.map(s=>s.isin)),ids=new Set(catalog.securities.map(s=>s.securityId)),want=isins?new Set(isins):null,candidates=[],skipped=[];
 for(const m of members.members){
  if(published.has(m.isin)||want&&!want.has(m.isin))continue;
  const reject=reason=>skipped.push({isin:m.isin,name:m.name,indexes:m.indexes,reason});
  if(m.resolution!=='RESOLVED'||!m.xetra||!m.issuer){reject(m.resolution||'UNRESOLVED_MEMBER');continue;}
  if(m.xetra.instrumentType!=='CS'||m.xetra.status!=='Active'||!/^[A-Z0-9]{2,6}$/.test(m.xetra.mnemonic||'')){reject('NO_ACTIVE_XETRA_CASH_SHARE_LINE');continue;}
  if(m.xetra.settlementCurrency!==ADMISSION_POLICY.currency){reject('XETRA_SETTLEMENT_CURRENCY_NOT_EUR');continue;}
  const c=coordinates(m);
  if(ids.has(c.securityId)){reject('SECURITY_ID_COLLISION:'+c.securityId);continue;}
  candidates.push({member:m,...c});
 }
 return {candidates:limit?candidates.slice(0,limit):candidates,deferred:limit?candidates.slice(limit).map(c=>c.member.isin):[],skipped};
}

/** Builds one security from its authenticated provider history (pure, no I/O).
 * Returns {security, series, long, history} or {rejected}. */
export function buildSecurity({candidate,result,now,calendarTo,xetraSha256,asOf}){
 const m=candidate.member,{symbol,canonicalTicker,securityId,listingId,companyId,instrumentId}=candidate,mic=ADMISSION_POLICY.mic,currency=ADMISSION_POLICY.currency;
 const reject=(reason,extra={})=>({rejected:{isin:m.isin,name:m.name,securityId,providerSymbol:symbol,indexes:m.indexes,reason,...extra}});
 if(!result?.ok)return reject('PROVIDER_REQUEST_FAILED:'+(result?.reason||'MISSING'));
 if(!result.complete)return reject('PROVIDER_PAGINATION_INCOMPLETE');
 const obs=result.observations;if(!obs.length)return reject('PROVIDER_NO_HISTORY');
 const types=[...new Set(obs.map(o=>o.raw.asset_type).filter(Boolean).map(t=>String(t).toUpperCase()))];
 if(types.some(t=>!ADMISSION_POLICY.providerAssetTypes.includes(t)))return reject('PROVIDER_ASSET_TYPE_NOT_STOCK',{assetTypes:types});
 const currencies=[...new Set(obs.map(o=>o.raw.price_currency??o.raw.currency).filter(Boolean).map(c=>String(c).toUpperCase()))];
 if(currencies.some(c=>c!==currency))return reject('PROVIDER_CURRENCY_NOT_EUR',{currencies});
 const quoteBasis={kind:'OFFICIAL_LISTING_QUOTE_REFERENCE',mic,providerSymbol:symbol,isin:m.isin,currency,quoteUnit:currency,sourceSha256:xetraSha256};
 const listing={listingKey:listingId,listingId,securityId,companyId,isin:m.isin,mic,providerSymbol:symbol,currency,quoteUnit:currency,quoteBasis};
 const first=obs.map(o=>o.normalized.tradingDate).filter(Boolean).sort()[0];if(!first)return reject('PROVIDER_NO_HISTORY');
 const cal=micCalendar(mic,first,calendarTo);
 let evaluated=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[]}),suffixFrom=null;
 // Unexplained breaks are never adjusted or joined: only the suffix after the
 // last critical date can be published (europe-discover-history.mjs rule).
 if(evaluated.criticalIssues.length){const last=evaluated.criticalIssues.map(i=>i.date).filter(Boolean).sort().at(-1);if(last){suffixFrom=shift(last,1);evaluated=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[],displayRange:{from:suffixFrom}});}}
 if(evaluated.chartStatus==='CHART_BLOCKED'||evaluated.criticalIssues.length||evaluated.reasonCodes.length)return reject('CLOSE_CHART_BLOCKED',{reasonCodes:evaluated.reasonCodes,criticalIssues:evaluated.criticalIssues.length,observations:evaluated.observationCount,lastDate:evaluated.lastDate});
 const rawHashes=[...new Set(result.responses.map(r=>r.sha256))].sort();
 const points=evaluated.points,segments=evaluated.segments;
 const p={...pick(evaluated,proofKeys),isin:m.isin,segmentsSha256:hash(segments),sourceEvaluatedAt:now,admission:{kind:'AUTHENTICATED_INDEX_MEMBER_ADMISSION',version:ADMISSION_POLICY.version,historyRequestedFrom:ADMISSION_POLICY.historyFrom,...(suffixFrom?{publishedFrom:suffixFrom,reason:'UNEXPLAINED_CLOSE_DISCONTINUITY_BEFORE'}:{}),rejectedObservations:evaluated.rejectedObservations.length}};
 p.evidenceRef={verified:true,sha256:hash({rawResponseSha256:rawHashes,sourceInputSha256:p.sourceInputSha256,pointsSha256:p.pointsSha256,segmentsSha256:p.segmentsSha256,calendarSha256:CALENDAR_SOURCE_SHA256,immutableExclusionsSha256:p.immutableExclusionsSha256})};
 // 1Y: the trailing year of the same real observations (refresh rule).
 const cut=yearBefore(p.lastDate),shortPoints=points.filter(x=>x[0]>cut),shortSegments=segments.map(g=>g.filter(x=>x[0]>cut)).filter(g=>g.length);
 if(shortPoints.length<2)return reject('INSUFFICIENT_MEANINGFUL_CLOSE_HISTORY',{observations:shortPoints.length});
 const oneYear=evaluateCloseChart({listing,observations:obs,calendar:cal,now,excludedQuarantineDates:[],displayRange:{from:shortPoints[0][0]}}),status1Y=oneYear.chartStatus==='CHART_READY'?'CHART_READY':'CHART_LIMITED';
 const shortProof={...p,firstDate:shortPoints[0][0],observationCount:shortPoints.length,spanDays:(Date.parse(p.lastDate)-Date.parse(shortPoints[0][0]))/DAY,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments),chartStatus:status1Y,status:status1Y,
  evidenceRef:{verified:true,sha256:hash({parent:p.evidenceRef.sha256,pointsSha256:hash(shortPoints),segmentsSha256:hash(shortSegments)})}};
 const ranges={MAX:{...p}};for(const k of LONG)if(Ranges.available(points,k))ranges[k]={...p};
 const noQuarantine=hash([]),w1=displayWindow(shortPoints,shortSegments,cal,mic,shortProof,noQuarantine),wMax=displayWindow(points,segments,cal,mic,p,noQuarantine);
 const display={version:'vu-discover-display-policy-2',ranges:{'1Y':publicWindow(w1)}};for(const k of Object.keys(ranges))display.ranges[k]=publicWindow(wMax);
 const providerMeta={symbol,mic,names:[...new Set(obs.map(o=>o.raw.name).filter(Boolean))].sort(),assetTypes:types,currencies,rawResponseSha256:rawHashes};
 const identityAdmission={version:'europe-discover-identity-2.0.0',status:'UNIVERSE_IDENTITY_READY',securityId,companyId,listingId,isin:m.isin,securityKey:'ISIN:'+m.isin,mic,providerSymbol:symbol,currency,
  issuerCountry:m.issuer.country,issuerCountryBasis:'GLEIF_ENTITY_JURISDICTION',assetType:'EQUITY',issuerBinding:'VERIFIED_LEGAL_ISSUER',issuerBindingBasis:m.issuer.basis,active:true,localListingPlausible:true,localListingBasis:ADMISSION_POLICY.localListingRule,duplicateResolved:true,
  evidenceRefs:[{kind:'AUTHENTICATED_PROVIDER_METADATA',sha256:hash(providerMeta),verified:true},{kind:'OFFICIAL_CASH_SHARE_REFERENCE',sha256:xetraSha256,verified:true},{kind:'OFFICIAL_LEGAL_ISSUER',sha256:m.issuer.recordSha256,verified:true}],reasonCodes:[]};
 const name=displayName(m);
 const l={listingId,instrumentId,ticker:symbol,providerSymbol:symbol,mic,exchange:mic,country:'DE',currency,aliases:[symbol,canonicalTicker],identityAdmission,latest:{date:p.lastDate,status:'LAST_VALID_SESSION'},history:{valid:true,observations:shortPoints.length,chartStatus:'CHART_LIMITED'},
  discoverChart:{...shortProof,ranges},provenance:{provider:'MARKETSTACK',priceBasis:'RAW_UNADJUSTED',evidenceRef:p.evidenceRef.sha256},adjustment:{status:'ADJUSTMENT_UNKNOWN'},discoverDisplay:display};
 const security={region:'EUROPE',securityId,companyId,instrumentId,name,ticker:symbol,canonicalTicker,isin:m.isin,shareClassId:'ISIN:'+m.isin,aliases:[symbol,canonicalTicker,name],primaryListingId:listingId,acceptance:'ACCEPTED',identity:{status:'VERIFIED'},
  indexes:INDEXES.filter(i=>m.indexes.includes(i)).map(index=>({index,asOf})),
  logo:{status:'LOGO_FALLBACK',key:null,companyId,initial:(name.match(/[\p{L}\p{N}]/u)||['?'])[0].toUpperCase(),issuerCountry:m.issuer.country,evidenceRef:ADMISSION_POLICY.version+':'+companyId,reason:'NO_EXACT_OFFICIAL_ISSUER_CENTRAL_MATCH',blocksIdentity:false},
  listings:[l],cardFundamentals:{status:'MISSING',metrics:[],marketCap:null,quantInputReady:false}};
 security.homeCardQuality=Home.homeCardQuality({symbol,companyName:name,securityId,companyId,listingId,region:'EUROPE',currency,asOf:p.lastDate,price:{value:w1._window.points.at(-1)[1]},priceSeries:{points:w1._window.points},visualQualityStatus:w1._q.visualQualityStatus,logoQuality:'LOGO_FALLBACK',performanceComparable:w1._segments.length===1,cardFundamentals:security.cardFundamentals});
 const provenance={provider:'MARKETSTACK',sourceInputSha256:p.sourceInputSha256,immutableExclusionsSha256:p.immutableExclusionsSha256};
 return {security,
  series:{securityId,listingId,range:'1Y',basis:'RAW_UNADJUSTED',currency,quoteUnit:currency,points:shortPoints,segments:shortSegments,sessionContinuity:'UNKNOWN',provenance:{...provenance,evidenceRef:shortProof.evidenceRef.sha256}},
  long:{securityId,listingId,range:'MAX',basis:'RAW_UNADJUSTED',currency,quoteUnit:currency,points,segments,sessionContinuity:'UNKNOWN',provenance:{...provenance,evidenceRef:p.evidenceRef.sha256}},
  ranges:Object.keys(ranges),summary:{securityId,isin:m.isin,lei:m.issuer.lei,providerSymbol:symbol,indexes:m.indexes,firstDate:p.firstDate,lastDate:p.lastDate,observations:p.observationCount,observations1Y:shortPoints.length,chart1Y:status1Y,...(suffixFrom?{publishedFrom:suffixFrom}:{})}};
}

/** Index tags of every published security from the membership file: German
 * index tags are replaced by the current membership, other tags stay. */
export function retagIndexes(catalog,members){
 const by=new Map(members.members.map(m=>[m.isin,m]));let tagged=0;
 for(const s of catalog.securities){const m=by.get(s.isin),other=(s.indexes||[]).filter(i=>!INDEXES.includes(typeof i==='string'?i:i.index));
  s.indexes=[...(m?INDEXES.filter(i=>m.indexes.includes(i)).map(index=>({index,asOf:members.asOf})):[]),...other];if(m)tagged++;}
 return tagged;
}

/** Pure merge: baseline + built securities -> next projection (no I/O). */
export function mergeAdmission({baseline,members,built,now,runSummary}){
 const catalog=structuredClone(baseline.catalog),known=new Set(catalog.securities.map(s=>s.securityId));
 for(const s of catalog.securities)for(const l of s.listings)delete l.discoverPublication;
 // Each new security must pass the unchanged gate on its own before it is appended.
 const admitted=[],rejected=[];
 for(const b of built){if(b.rejected){rejected.push(b.rejected);continue;}
  if(known.has(b.security.securityId)){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,reason:'ALREADY_PUBLISHED'});continue;}
  let alone;try{alone=Sessions.refreshCatalog({securities:[b.security]},baseline.calendar,{now}).securities[0];}catch(e){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,providerSymbol:b.summary.providerSymbol,reason:'SESSION_PROOF_FAILED:'+e.message});continue;}
  const e=Admission.evaluate(alone,alone.listings[0],now);
  if(!e.DISCOVER_ELIGIBLE){rejected.push({isin:b.summary.isin,securityId:b.security.securityId,providerSymbol:b.summary.providerSymbol,reason:'DISCOVER_ADMISSION_FAILED',admissionReasons:e.discoverReasonCodes});continue;}
  admitted.push(b);known.add(b.security.securityId);}
 for(const b of admitted)catalog.securities.push(b.security);
 const companyIds=new Set(catalog.companies.map(c=>c.companyId));for(const b of admitted)if(!companyIds.has(b.security.companyId)){catalog.companies.push({companyId:b.security.companyId});companyIds.add(b.security.companyId);}
 const tagged=retagIndexes(catalog,members);
 const projected=Sessions.refreshCatalog(catalog,baseline.calendar,{now});
 // Previously blocked securities keep their recorded entry (reason of the last
 // refresh); every other one must still pass the unchanged gate.
 const prev=new Map((baseline.manifest.publication?.blocked||[]).map(b=>[b.securityId,b])),blocked=[];
 for(const s of projected.securities){const l=s.listings[0];if(prev.has(s.securityId)){blocked.push(prev.get(s.securityId));continue;}
  const e=Admission.evaluate(s,l,now);if(e.DISCOVER_ELIGIBLE)continue;
  blocked.push({securityId:s.securityId,ticker:l.ticker,mic:l.mic,...Isolation.classify(null,[],e.discoverReasonCodes),admissionReasons:e.discoverReasonCodes});}
 const universe=projected.securities.length,preExcluded=baseline.manifest.refresh?.preExcluded??[],delisted=baseline.manifest.refresh?.delisted??[],counted=Isolation.counted(blocked,preExcluded,delisted),limit=Isolation.maxBlockedFor(universe);
 if(counted.length>limit)return {failure:'BLOCKED_SHARE_LIMIT_EXCEEDED:'+counted.length+'>'+limit,admitted,rejected};
 const publication=Isolation.build(blocked,now,sha,preExcluded,delisted,universe),flagged=new Map(publication.blocked.map(b=>[b.securityId,b]));
 for(const s of projected.securities){const b=flagged.get(s.securityId);s.listings[0].discoverPublication=b?{status:'BLOCKED',reasonClass:b.reasonClass,reasonCode:b.reasonCode}:{status:'ADMITTED'};}
 const wrong=projected.securities.filter(s=>Admission.evaluate(s,s.listings[0],now).DISCOVER_ELIGIBLE===flagged.has(s.securityId)).map(s=>s.securityId);
 if(wrong.length)return {failure:'PUBLICATION_ISOLATION_INCONSISTENT:'+wrong.slice(0,5).join(','),admitted,rejected};
 return {catalog:projected,publication,admitted,rejected,tagged,runSummary,failure:null};
}

/** Emits the merged projection into the producer-owned directory. */
export async function writeAdmission({root,out,baseline,baselineDir=join(root,'discover/data/europe'),merged,members,membersSha256,now,skipped=[],deferred=[]}){
 const output=resolve(out);if(output.startsWith(resolve(root)+'/')&&output!==resolve(root,'discover/data/europe'))throw Error('OWNED_OUTPUT_PATH_REQUIRED');
 // Unchanged histories stay byte-identical; a separate output directory gets copies.
 if(output!==resolve(baselineDir))for(const d of ['series','series-long'])await cp(join(baselineDir,d),join(output,d),{recursive:true});
 const manifest=structuredClone(baseline.manifest);
 async function emit(name,data){const bytes=JSON.stringify(data)+'\n';if(bytes.includes('/workspace/')||bytes.includes('access_key')||bytes.includes('evidenceRoot')||bytes.includes('normalizedPath')||bytes.includes('rawResponseId'))throw Error('PRIVATE_EVIDENCE_DISCLOSURE');const path=join(output,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes);return{url:'/discover/data/europe/'+name,sha256:sha(bytes),bytes:Buffer.byteLength(bytes)};}
 for(const b of merged.admitted){const id=b.security.securityId;manifest.series[id]=await emit('series/'+id+'.json',b.series);const bind=await emit('series-long/'+id+'.json',b.long);manifest.history[id]=Object.fromEntries(b.ranges.map(k=>[k,bind]));}
 const sortKeys=o=>Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]]));manifest.series=sortKeys(manifest.series);manifest.history=sortKeys(manifest.history);
 manifest.catalog=await emit('catalog.json',merged.catalog);manifest.calendar=await emit('calendar.json',baseline.calendar);
 if(manifest.calendar.sha256!==baseline.manifest.calendar.sha256)throw Error('PUBLISHED_CALENDAR_CHANGED');
 manifest.generatedAt=now;manifest.securityCount=merged.catalog.securities.length;manifest.companyCount=new Set(merged.catalog.securities.map(s=>s.companyId)).size;
 manifest.universe={version:Isolation.UNIVERSE_VERSION,reviewedBaseline:Isolation.POLICY.reviewedBaseline,securityCount:manifest.securityCount,
  rule:'reviewed 449 (October 2026) plus securities admitted by scripts/marketstack/europe-discover-admission.mjs; never smaller than the reviewed baseline',
  admitted:[...(baseline.manifest.universe?.admitted||[]),...merged.admitted.map(b=>({securityId:b.security.securityId,isin:b.summary.isin,admittedAt:now,source:ADMISSION_POLICY.version}))]};
 manifest.publication=merged.publication;
 const r=merged.runSummary||{};
 manifest.admission={version:ADMISSION_POLICY.version,evaluatedAt:now,provider:'MARKETSTACK',membersSource:{path:'/'+MEMBERS_PATH,sha256:membersSha256,asOf:members.asOf},xetraReference:{sha256:members.xetraReference.sha256,dateLastUpdate:members.xetraReference.dateLastUpdate},
  requests:r.requests??0,reservedCredits:r.reservedCredits??0,actualBilledCredits:r.actualBilledCredits??'UNKNOWN',quota:r.quota??null,localListingRule:ADMISSION_POLICY.localListingRule,
  admitted:merged.admitted.map(b=>b.summary),rejected:[...skipped,...merged.rejected],deferred,indexTagged:merged.tagged};
 Isolation.verify(manifest,merged.catalog,sha);
 await emit('manifest.json',manifest);return manifest;
}

export async function admitPublication({root=process.cwd(),out,privateDir,now=new Date().toISOString(),apiKey=process.env.MARKETSTACK_API_KEY,fetchImpl,maxCredits=ADMISSION_POLICY.defaultMaxCredits,isins=null,limit=null,dryRun=false,reportPath,sleep,minQuotaRemaining=QUOTA_POLICY.minRemaining,baselineDir,membersPath=join(root,MEMBERS_PATH)}={}){
 if(!out)throw Error('EXPLICIT_OUTPUT_REQUIRED');
 maxCredits=Number(maxCredits);if(!Number.isSafeInteger(maxCredits)||maxCredits<1||maxCredits>ADMISSION_POLICY.hardCap)throw Error('INVALID_CREDIT_CAP');
 const baseline=await loadBaseline(root,baselineDir??join(root,'discover/data/europe')),membersBytes=await readFile(membersPath),members=JSON.parse(membersBytes);
 const {candidates,skipped,deferred}=admissionCandidates(members,baseline.catalog,{isins,limit:limit?Number(limit):null});
 const today=new Date(now).toISOString().slice(0,10),operations=candidates.map(c=>({securityId:c.securityId,listing:{securityId:c.securityId,listingId:c.listingId,providerTicker:c.symbol,mic:ADMISSION_POLICY.mic,currency:ADMISSION_POLICY.currency,isin:c.member.isin},from:ADMISSION_POLICY.historyFrom,to:today}));
 const worst=estimateEuropeBatch(operations.map(o=>({endpoint:'/eod',params:{symbols:o.listing.providerTicker},pages:ADMISSION_POLICY.maxPagesPerListing,attempts:1})));
 const plan={candidates:candidates.map(c=>({isin:c.member.isin,securityId:c.securityId,providerSymbol:c.symbol,indexes:c.member.indexes})),skipped,deferred,requestsAtLeast:operations.length,worstCaseCredits:worst.credits,maxCredits};
 if(worst.credits>maxCredits)throw Error('PLANNED_REQUESTS_EXCEED_CREDIT_CAP:'+worst.credits+'>'+maxCredits);
 if(dryRun){if(reportPath)await writeFile(reportPath,JSON.stringify({plan},null,1)+'\n');return {dryRun:true,plan,requests:0};}
 let results=new Map(),summary={requests:0,reservedCredits:0,...usageLedger().summary()};
 if(operations.length){const c=await collect({operations,apiKey,fetchImpl,privateDir,maxCredits,sleep,minRemaining:Number(minQuotaRemaining),maxPages:ADMISSION_POLICY.maxPagesPerListing,runId:'europe-discover-admission'});results=c.results;summary=c.summary;
  if(summary.terminalReason){if(reportPath)await writeFile(reportPath,JSON.stringify({plan,run:summary,failure:'PROVIDER_RUN_STOPPED:'+summary.terminalReason},null,1)+'\n');throw Error('PROVIDER_RUN_STOPPED:'+summary.terminalReason);}}
 const calendarTo=baseline.calendar.calendars[ADMISSION_POLICY.mic]?.coverageTo;if(!calendarTo)throw Error('XETR_PUBLICATION_CALENDAR_REQUIRED');
 const built=candidates.map(c=>buildSecurity({candidate:c,result:results.get(c.securityId),now,calendarTo,xetraSha256:members.xetraReference.sha256,asOf:members.asOf}));
 const merged=mergeAdmission({baseline,members,built,now,runSummary:summary});
 const report={plan,run:summary,admitted:merged.admitted.map(b=>b.summary),rejected:[...skipped,...merged.rejected],deferred,failure:merged.failure,universe:{before:baseline.catalog.securities.length,after:merged.catalog?.securities.length??null},blocked:merged.publication?.blockedCount??null,maxBlocked:merged.publication?.policy.maxBlocked??null};
 if(reportPath)await writeFile(reportPath,JSON.stringify(report,null,1)+'\n');
 if(merged.failure)throw Error(merged.failure);
 await writeAdmission({root,out,baseline,baselineDir:baselineDir??join(root,'discover/data/europe'),merged,members,membersSha256:sha(membersBytes),now,skipped,deferred});
 return report;
}
