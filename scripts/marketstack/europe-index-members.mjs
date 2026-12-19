/** Quellenaufloesung fuer die Europa-Aufnahme (Owner-Entscheidung 19.12.2026).
 *
 * Eingang: providers/marketstack/europe-index-members.json (DAX, MDAX, SDAX,
 * TecDAX je ISIN, oeffentliche Tatsache mit Quelle und Stand).
 * Ergaenzt je Mitglied, ohne Marketstack-Anfrage:
 *   - xetra:  die Zeile der amtlichen Xetra-Instrumentenliste
 *             (t7-xetr-allTradableInstruments.csv der Deutschen Boerse):
 *             Mnemonic, Instrumenttyp, Status, Abwicklungswaehrung. Die
 *             Datei selbst wird nicht committet, nur ihr SHA-256 und die
 *             wenigen Felder je Mitglied (Referenzdaten, keine Kurse).
 *   - issuer: der GLEIF-Datensatz zur ISIN (ISIN-LEI-Zuordnung von GLEIF und
 *             ANNA, CC0): LEI, rechtlicher Name, Rechtsordnung, Status.
 * Die Aufnahme (scripts/marketstack/europe-discover-admission.mjs) liest nur
 * diese Datei und Marketstack-Schlusskurse.
 *
 *   node scripts/marketstack/europe-index-members.mjs --xetraCsv <datei> --xetraUrl <url> \
 *     [--members providers/marketstack/europe-index-members.json] --out <datei>
 */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const MEMBERS_PATH='providers/marketstack/europe-index-members.json';
export const INDEXES=Object.freeze(['DAX','MDAX','SDAX','TecDAX']);
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const ISIN=/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/** Parses the official Xetra instrument list (semicolon CSV, latin1, two
 * header lines before the column header). */
export function parseXetraCsv(bytes){
 const text=Buffer.isBuffer(bytes)?bytes.toString('latin1'):String(bytes),lines=text.split(/\r?\n/);
 if(!/^Market:;XETR/.test(lines[0]||''))throw Error('XETRA_INSTRUMENT_LIST_REQUIRED');
 const updated=(lines[1]||'').match(/^Date Last Update:;(\d{2})\.(\d{2})\.(\d{4})/);if(!updated)throw Error('XETRA_INSTRUMENT_LIST_DATE_REQUIRED');
 const head=lines[2].split(';'),col=n=>{const i=head.indexOf(n);if(i<0)throw Error('XETRA_COLUMN_MISSING:'+n);return i;};
 const c={productStatus:col('Product Status'),instrumentStatus:col('Instrument Status'),instrument:col('Instrument'),isin:col('ISIN'),mnemonic:col('Mnemonic'),mic:col('MIC Code'),instrumentType:col('Instrument Type'),settlementCurrency:col('Settlement Currency'),primaryMarketMic:col('Primary Market MIC Code'),productGroup:col('Product Assignment Group Description')};
 const rows=lines.slice(3).map(l=>l.split(';')).filter(r=>r.length>=head.length-1&&ISIN.test(r[c.isin]||'')).map(r=>Object.fromEntries(Object.entries(c).map(([k,i])=>[k,(r[i]||'').trim()])));
 return {dateLastUpdate:updated[3]+'-'+updated[2]+'-'+updated[1],rows};
}

/** The tradable ordinary-share line of an ISIN: active, cash share (CS), on XETR. */
export function xetraLine(rows,isin){
 const hits=rows.filter(r=>r.isin===isin&&r.mic==='XETR'&&r.productStatus==='Active'&&r.instrumentStatus==='Active'&&r.instrumentType==='CS');
 return hits.length===1?hits[0]:null;
}

/** Normalized GLEIF issuer record for an ISIN (exactly one LEI). */
export function gleifIssuer(body,isin,basis='GLEIF_ISIN_LEI_MAPPING'){
 const data=Array.isArray(body?.data)?body.data:body?.data?[body.data]:[];
 if(data.length!==1)return {status:data.length?'AMBIGUOUS_LEI':'NO_LEI_FOR_ISIN'};
 const a=data[0].attributes||{},e=a.entity||{},r=a.registration||{},jurisdiction=typeof e.jurisdiction==='string'?e.jurisdiction:null;
 const record={lei:a.lei||data[0].id,isin,legalName:e.legalName?.name??null,jurisdiction,country:jurisdiction?jurisdiction.slice(0,2).toUpperCase():(e.legalAddress?.country??null),legalAddressCountry:e.legalAddress?.country??null,entityStatus:e.status??null,registrationStatus:r.status??null,otherNames:(e.otherNames||[]).map(n=>n?.name).filter(Boolean),headquartersCountry:e.headquartersAddress?.country??null,category:e.category??null,basis};
 if(!/^[A-Z0-9]{20}$/.test(record.lei||'')||!record.legalName||!/^[A-Z]{2}$/.test(record.country||''))return {status:'GLEIF_RECORD_INCOMPLETE'};
 return {status:'RESOLVED',...record,recordSha256:hash(record)};
}

/** Scope of a member: an index member (DAX, MDAX, SDAX, TecDAX) or, since
 * 19.12.2026, any other German equity with an active Xetra cash-share line. */
export const SCOPES=Object.freeze({INDEX:'INDEX',GERMAN:'GERMAN_XETRA_EQUITY'});
/** Index groups of the Xetra instrument list (Product Assignment Group
 * Description). TecDAX is not a product group; it overlaps DAX/MDAX/SDAX. */
export const XETRA_INDEX_GROUPS=Object.freeze(['DAX','MDAX','SDAX']);
export const EXPECTED_COUNTS=Object.freeze({DAX:40,MDAX:50,SDAX:70,TecDAX:30});
/** Secondary or temporary Xetra lines of a share that already trades under its
 * main line: young shares (JGE), tendered shares (Z.VK., VERK.), converted
 * lines (KONV.) and new registered shares (N.NA). Never a separate security. */
export const SECONDARY_LINE=/(^|[\s.])(JGE|Z\.\s?VK\.?|VERK\.?|KONV\.?|N\.NA)(?=$|[\s.])/;
/** Product groups of non-European issuers on Xetra: never German issuers. */
export const NON_EUROPE_GROUPS=Object.freeze(['NORDAMERIKA','ASIEN','AUSTRALIEN NEUSEELAND OZEANIEN','SUEDAMERIKA MITTELAMERIKA']);
/** German issuer (rule GERMAN_ISSUER_LISTED_ON_XETRA): GLEIF legal
 * jurisdiction DE or GLEIF headquarters country DE. */
export const germanIssuer=issuer=>!!issuer&&(issuer.country==='DE'||issuer.headquartersCountry==='DE');

const activeCs=rows=>rows.filter(r=>r.mic==='XETR'&&r.productStatus==='Active'&&r.instrumentStatus==='Active'&&r.instrumentType==='CS');
const xetraFields=line=>({mnemonic:line.mnemonic,instrument:line.instrument,instrumentType:line.instrumentType,status:'Active',settlementCurrency:line.settlementCurrency,primaryMarketMic:line.primaryMarketMic||null,productGroup:line.productGroup||null});

/** Index membership after the review: DAX/MDAX/SDAX from the Xetra product
 * group of the member's own ISIN (official Deutsche Boerse reference data of
 * the list date), TecDAX carried from the input (the review source names no
 * TecDAX change). Pure; GLEIF lookups come in as `issuerOf`. */
export function reviewIndexMembership(indexMembers,rows,issuerOf){
 const groups=new Map();for(const r of activeCs(rows))if(XETRA_INDEX_GROUPS.includes(r.productGroup))groups.set(r.isin,r);
 const kept=[],removed=[],added=[],otherClasses=[];
 for(const m of indexMembers){const g=groups.get(m.isin)?.productGroup,indexes=INDEXES.filter(i=>i===g||i==='TecDAX'&&m.indexes.includes('TecDAX'));
  if(indexes.length)kept.push({...m,indexes});else removed.push({isin:m.isin,name:m.name,before:m.indexes});
  if(g&&!m.indexes.includes(g))added.push({isin:m.isin,name:m.name,index:g,before:m.indexes.filter(i=>i!=='TecDAX')});}
 const leis=new Set(kept.map(m=>issuerOf(m.isin)?.lei).filter(Boolean)),known=new Set(indexMembers.map(m=>m.isin));
 for(const [isin,r] of [...groups].sort(([a],[b])=>a<b?-1:1)){if(known.has(isin))continue;
  const lei=issuerOf(isin)?.lei;
  if(lei&&leis.has(lei)){otherClasses.push({isin,instrument:r.instrument,index:r.productGroup,reason:'OTHER_SHARE_CLASS_OF_INDEX_MEMBER'});continue;}
  kept.push({isin,name:issuerOf(isin)?.legalName??r.instrument,indexes:[r.productGroup]});added.push({isin,name:r.instrument,index:r.productGroup,before:[]});}
 return {members:kept,removed,added,otherClasses};
}

async function gleifLookup(fetchImpl,sleep,cache,isin,reviewLei){
 if(cache.has(isin))return cache.get(isin);
 const get=async url=>{for(let attempt=0;;attempt++){const res=await fetchImpl(url,{headers:{accept:'application/vnd.api+json'}});if(res.ok)return res.json();if(attempt>=2||res.status<500&&res.status!==429)throw Error('GLEIF_REQUEST_FAILED:'+url.split('/').pop()+':'+res.status);await sleep(2000*(attempt+1));}};
 let issuer=gleifIssuer(await get('https://api.gleif.org/api/v1/lei-records?filter%5Bisin%5D='+encodeURIComponent(isin)),isin);
 // GLEIF fuehrt nicht jede ISIN (ANNA-Zuordnung fehlt, oft bei LU/BG/NL). Dann gilt nur
 // ein im Eingang benannter LEI (leiReview: Emittent namentlich gegen die
 // Xetra-Instrumentbezeichnung geprueft), und nur wenn GLEIF ihn als aktiv fuehrt.
 if(issuer.status==='NO_LEI_FOR_ISIN'&&typeof reviewLei==='string')issuer=gleifIssuer(await get('https://api.gleif.org/api/v1/lei-records/'+encodeURIComponent(reviewLei)),isin,'GLEIF_LEI_RECORD_NAME_REVIEWED');
 if(issuer.status==='RESOLVED'&&issuer.entityStatus!=='ACTIVE')issuer={status:'ISSUER_NOT_ACTIVE'};
 cache.set(isin,issuer);await sleep(150);return issuer;
}

/** Resolves the membership file: index members (optionally re-derived from the
 * Xetra product groups after an index review) plus, with germanEquities, every
 * other German equity with an active Xetra cash-share line in EUR. */
export async function resolveMembers({members,xetraCsv,xetraUrl,fetchImpl=globalThis.fetch,now=new Date().toISOString(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),indexReview=null,germanEquities=false,reviewedIssuers=[]}){
 if(!['vu-europe-index-members-1','vu-europe-index-members-2'].includes(members?.schema)||!Array.isArray(members.members))throw Error('INDEX_MEMBERS_REQUIRED');
 if(typeof xetraUrl!=='string'||!xetraUrl.startsWith('https://'))throw Error('XETRA_SOURCE_URL_REQUIRED');
 const list=parseXetraCsv(xetraCsv),cache=new Map(),review=new Map([...members.members.filter(m=>m.leiReview?.lei).map(m=>[m.isin,m.leiReview]),...reviewedIssuers.map(r=>[r.isin,r])]);
 const lookup=isin=>gleifLookup(fetchImpl,sleep,cache,isin,review.get(isin)?.lei);
 let index=members.members.filter(m=>(m.scope??SCOPES.INDEX)===SCOPES.INDEX).map(m=>({isin:m.isin,name:m.name,indexes:m.indexes,...(m.leiReview?{leiReview:m.leiReview}:{})}));
 for(const m of index)if(!ISIN.test(m.isin)||!Array.isArray(m.indexes)||!m.indexes.length||m.indexes.some(i=>!INDEXES.includes(i)))throw Error('INDEX_MEMBER_INVALID:'+m.isin);
 let reviewResult=null;
 if(indexReview){
  for(const m of index)await lookup(m.isin);
  for(const r of activeCs(list.rows))if(XETRA_INDEX_GROUPS.includes(r.productGroup))await lookup(r.isin);
  reviewResult=reviewIndexMembership(index,list.rows,isin=>{const x=cache.get(isin);return x?.status==='RESOLVED'?x:null;});
  index=reviewResult.members.map(m=>({...m,...(review.has(m.isin)&&!m.leiReview?{leiReview:review.get(m.isin)}:{})}));
  const counts=Object.fromEntries(INDEXES.map(i=>[i,index.filter(m=>m.indexes.includes(i)).length]));
  if(INDEXES.some(i=>counts[i]!==EXPECTED_COUNTS[i]))throw Error('INDEX_REVIEW_COUNT_MISMATCH:'+JSON.stringify(counts));
  // Cross-check against the index provider's announcement (STOXX): every
  // named addition is a member of that index, every deletion is not.
  for(const c of indexReview.announcement?.changes||[]){const m=index.find(x=>x.isin===c.isin),has=!!m&&m.indexes.includes(c.index);
   if(c.change==='Addition'?!has:has)throw Error('INDEX_REVIEW_ANNOUNCEMENT_MISMATCH:'+c.index+':'+c.isin+':'+c.change);}
 }
 const out={...structuredClone(members),schema:'vu-europe-index-members-2'},resolved=[];
 for(const m of index){
  const line=xetraLine(list.rows,m.isin),issuer=await lookup(m.isin);
  const r={...m,scope:SCOPES.INDEX,xetra:line?xetraFields(line):null,issuer:issuer.status==='RESOLVED'?(({status,...rest})=>rest)(issuer):null};
  r.resolution=!line?'NO_ACTIVE_XETRA_CASH_SHARE_LINE':!r.issuer?'GLEIF_'+issuer.status:'RESOLVED';resolved.push(r);
 }
 const excluded=[];
 if(germanEquities){
  const taken=new Set(resolved.map(m=>m.isin));
  for(const line of activeCs(list.rows).sort((a,b)=>a.isin<b.isin?-1:1)){
   if(taken.has(line.isin)||NON_EUROPE_GROUPS.includes(line.productGroup))continue;
   const de=line.isin.startsWith('DE');
   if(!de&&!review.has(line.isin)&&line.settlementCurrency!=='EUR')continue;
   const skip=reason=>excluded.push({isin:line.isin,instrument:line.instrument,mnemonic:line.mnemonic,reason});
   if(SECONDARY_LINE.test(line.instrument)){if(de)skip('SECONDARY_OR_TEMPORARY_XETRA_LINE');continue;}
   const issuer=await lookup(line.isin);
   if(issuer.status!=='RESOLVED'){if(de)skip('GLEIF_'+issuer.status);continue;}
   if(!germanIssuer(issuer)){if(de)skip('ISSUER_NOT_GERMAN_PER_GLEIF');continue;}
   if(line.settlementCurrency!=='EUR'){skip('XETRA_SETTLEMENT_CURRENCY_NOT_EUR');continue;}
   const {status,...rest}=issuer;taken.add(line.isin);
   resolved.push({isin:line.isin,name:issuer.legalName,indexes:[],scope:SCOPES.GERMAN,...(review.has(line.isin)?{leiReview:review.get(line.isin)}:{}),xetra:xetraFields(line),issuer:rest,resolution:'RESOLVED'});
  }
 }
 out.members=resolved.sort((a,b)=>a.isin<b.isin?-1:1);
 if(germanEquities)out.description='Zusammensetzung von DAX, MDAX, SDAX und TecDAX je ISIN (scope INDEX) und alle weiteren deutschen Aktien mit aktiver Xetra-Stammaktienzeile in EUR (scope GERMAN_XETRA_EQUITY, Emittent laut GLEIF mit Rechtsordnung oder Hauptsitz DE). Eingang der Europa-Aufnahme (scripts/marketstack/europe-discover-admission.mjs) und der Index-Kennzeichnung im Europa-Katalog. Owner-Entscheidungen 19.12.2026: jedes Mitglied der vier Indizes und moeglichst viele deutsche Aktien gehoeren ins Europa-Discover-Universum.';
 if(indexReview?.sources)out.sources=[...indexReview.sources,...(members.sources||[]).filter(u=>!indexReview.sources.includes(u))];
 if(indexReview?.asOf)out.asOf=indexReview.asOf;
 out.counts={...Object.fromEntries(INDEXES.map(i=>[i,out.members.filter(m=>m.indexes.includes(i)).length])),germanEquities:out.members.filter(m=>m.scope===SCOPES.GERMAN).length};
 out.excluded=excluded;
 if(reviewResult)out.indexReview={...indexReview,rule:'DAX/MDAX/SDAX aus der Product Assignment Group der eigenen ISIN in der amtlichen Xetra-Instrumentenliste (Stand der Liste); TecDAX aus dem Eingang, sofern die Review-Quelle keine TecDAX-Aenderung nennt; weitere Gattungen eines Mitglieds (gleicher LEI) sind keine Indexmitglieder',
  added:reviewResult.added,removed:reviewResult.removed,otherShareClasses:reviewResult.otherClasses};
 out.xetraReference={url:xetraUrl,file:'t7-xetr-allTradableInstruments.csv',dateLastUpdate:list.dateLastUpdate,sha256:sha(Buffer.isBuffer(xetraCsv)?xetraCsv:Buffer.from(xetraCsv,'latin1')),retrievedAt:now,fields:'ISIN, Mnemonic, Instrument, Instrument Type, Status, Settlement Currency, Primary Market MIC Code, Product Assignment Group Description'};
 out.gleif={api:'https://api.gleif.org/api/v1/lei-records?filter[isin]=',license:'CC0 1.0 (GLEIF Golden Copy)',retrievedAt:now,fields:'LEI, legal name, jurisdiction, legal address and headquarters country, entity status and category'};
 out.resolved=out.members.filter(m=>m.resolution==='RESOLVED').length;
 return out;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
 if(!args.out||!args.xetraCsv)throw Error('EXPLICIT_OUTPUT_AND_XETRA_CSV_REQUIRED');
 const members=JSON.parse(await readFile(args.members||MEMBERS_PATH,'utf8'));
 const result=await resolveMembers({members,xetraCsv:await readFile(args.xetraCsv),xetraUrl:args.xetraUrl,
  indexReview:args.indexReview?JSON.parse(await readFile(args.indexReview,'utf8')):null,germanEquities:args.germanEquities==='true',
  reviewedIssuers:args.reviewedIssuers?JSON.parse(await readFile(args.reviewedIssuers,'utf8')):[]});
 await writeFile(args.out,JSON.stringify(result,null,1)+'\n');
 console.log(JSON.stringify({members:result.members.length,counts:result.counts,resolved:result.resolved,excluded:result.excluded.length,unresolved:result.members.filter(m=>m.resolution!=='RESOLVED').map(m=>m.isin+':'+m.resolution)}));
}
