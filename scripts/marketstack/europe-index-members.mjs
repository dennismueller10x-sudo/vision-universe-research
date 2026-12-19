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
 const record={lei:a.lei||data[0].id,isin,legalName:e.legalName?.name??null,jurisdiction,country:jurisdiction?jurisdiction.slice(0,2).toUpperCase():(e.legalAddress?.country??null),legalAddressCountry:e.legalAddress?.country??null,entityStatus:e.status??null,registrationStatus:r.status??null,otherNames:(e.otherNames||[]).map(n=>n?.name).filter(Boolean),basis};
 if(!/^[A-Z0-9]{20}$/.test(record.lei||'')||!record.legalName||!/^[A-Z]{2}$/.test(record.country||''))return {status:'GLEIF_RECORD_INCOMPLETE'};
 return {status:'RESOLVED',...record,recordSha256:hash(record)};
}

export async function resolveMembers({members,xetraCsv,xetraUrl,fetchImpl=globalThis.fetch,now=new Date().toISOString(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 if(members?.schema!=='vu-europe-index-members-1'||!Array.isArray(members.members))throw Error('INDEX_MEMBERS_REQUIRED');
 if(typeof xetraUrl!=='string'||!xetraUrl.startsWith('https://'))throw Error('XETRA_SOURCE_URL_REQUIRED');
 const list=parseXetraCsv(xetraCsv),out=structuredClone(members);
 for(const m of out.members){
  if(!ISIN.test(m.isin)||!Array.isArray(m.indexes)||!m.indexes.length||m.indexes.some(i=>!INDEXES.includes(i)))throw Error('INDEX_MEMBER_INVALID:'+m.isin);
  const line=xetraLine(list.rows,m.isin);
  m.xetra=line?{mnemonic:line.mnemonic,instrument:line.instrument,instrumentType:line.instrumentType,status:'Active',settlementCurrency:line.settlementCurrency,primaryMarketMic:line.primaryMarketMic||null,productGroup:line.productGroup||null}:null;
  const res=await fetchImpl('https://api.gleif.org/api/v1/lei-records?filter%5Bisin%5D='+encodeURIComponent(m.isin),{headers:{accept:'application/vnd.api+json'}});
  if(!res.ok)throw Error('GLEIF_REQUEST_FAILED:'+m.isin+':'+res.status);
  let issuer=gleifIssuer(await res.json(),m.isin);
  // GLEIF fuehrt nicht jede ISIN (ANNA-Zuordnung fehlt, oft bei LU/BG). Dann gilt nur
  // ein im Eingang benannter LEI (leiReview: Emittent namentlich gegen die
  // Xetra-Instrumentbezeichnung geprueft), und nur wenn GLEIF ihn als aktiv fuehrt.
  if(issuer.status==='NO_LEI_FOR_ISIN'&&typeof m.leiReview?.lei==='string'){
   const r2=await fetchImpl('https://api.gleif.org/api/v1/lei-records/'+encodeURIComponent(m.leiReview.lei),{headers:{accept:'application/vnd.api+json'}});
   if(!r2.ok)throw Error('GLEIF_REQUEST_FAILED:'+m.leiReview.lei+':'+r2.status);
   issuer=gleifIssuer(await r2.json(),m.isin,'GLEIF_LEI_RECORD_NAME_REVIEWED');
  }
  if(issuer.status==='RESOLVED'&&issuer.entityStatus!=='ACTIVE')issuer={status:'ISSUER_NOT_ACTIVE'};m.issuer=issuer.status==='RESOLVED'?(({status,...rest})=>rest)(issuer):null;
  m.resolution=!line?'NO_ACTIVE_XETRA_CASH_SHARE_LINE':!m.issuer?'GLEIF_'+issuer.status:'RESOLVED';
  await sleep(250);
 }
 out.xetraReference={url:xetraUrl,file:'t7-xetr-allTradableInstruments.csv',dateLastUpdate:list.dateLastUpdate,sha256:sha(Buffer.isBuffer(xetraCsv)?xetraCsv:Buffer.from(xetraCsv,'latin1')),retrievedAt:now,fields:'ISIN, Mnemonic, Instrument, Instrument Type, Status, Settlement Currency, Primary Market MIC Code, Product Assignment Group Description'};
 out.gleif={api:'https://api.gleif.org/api/v1/lei-records?filter[isin]=',license:'CC0 1.0 (GLEIF Golden Copy)',retrievedAt:now};
 out.resolved=out.members.filter(m=>m.resolution==='RESOLVED').length;
 return out;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
 if(!args.out||!args.xetraCsv)throw Error('EXPLICIT_OUTPUT_AND_XETRA_CSV_REQUIRED');
 const members=JSON.parse(await readFile(args.members||MEMBERS_PATH,'utf8')),result=await resolveMembers({members,xetraCsv:await readFile(args.xetraCsv),xetraUrl:args.xetraUrl});
 await writeFile(args.out,JSON.stringify(result,null,1)+'\n');
 console.log(JSON.stringify({members:result.members.length,resolved:result.resolved,unresolved:result.members.filter(m=>m.resolution!=='RESOLVED').map(m=>m.isin+':'+m.resolution)}));
}
