/** Mitglieder der grossen europaeischen Leitindizes je ISIN (Owner 20.12.2026:
 * "Die grossen deutschen und europaeischen Indizes sollten unbedingt gefuellt sein").
 *
 * Eingang der Europa-Aufnahme fuer alle Handelsplaetze ausser Xetra
 * (scripts/marketstack/europe-discover-admission.mjs, Scope EUROPE_INDEX_MEMBER)
 * und der Index-Kennzeichnung im Europa-Katalog (auch fuer deutsche Mitglieder
 * des EURO STOXX 50).
 *
 * Quellen je Index (keine Kurse):
 *   - Zusammensetzung: Wikipedia-Tabelle der Indexseite (action=raw, SHA-256 und
 *     Abrufzeit je Seite). Die Anbieterlisten (Euronext, Nasdaq Nordic, SIX,
 *     STOXX, FTSE Russell) sind nicht frei maschinenlesbar; die Tabelle wird
 *     deshalb gegengeprueft (Anzahl je Index = Sollgroesse, ISIN je Zeile ueber
 *     Wikipedia-ISIN, den veroeffentlichten Katalog oder die Marketstack-
 *     Tickermetadaten, Emittent ueber GLEIF mit Namensabgleich).
 *   - ISIN: Wikipedia-Zelle, sonst veroeffentlichter Europa-Katalog (gleiches
 *     Anbietersymbol), sonst Marketstack /tickers/{symbol} (Anbieter-ISIN und MIC
 *     der Probe; die Aufnahme prueft die Bindung im eigenen Lauf erneut).
 *   - Emittent: GLEIF ISIN->LEI (CC0).
 * Eine Aktie mit mehreren Notierungen (ArcelorMittal, Stellantis, Nordea, Shell)
 * wird genau einmal aufgenommen: am Handelsplatz des ISIN-Landes, sonst des
 * GLEIF-Sitzlandes, sonst an der ersten genannten Notierung.
 *
 *   node scripts/marketstack/europe-blue-chip-members.mjs --providerMetadata <json> --providerMetadataSource <text> --out <datei> [--wikiDir <dir> --wikiRetrievedAt <iso>]
 * Die Anbieter-Metadaten (Symbol -> ISIN, MIC, Name) stammen aus Probelaeufen
 * (europe-discover-refresh.yml, /tickers/{symbol}); sie werden nicht committet,
 * nur ihr Hash und die Bindung je Mitglied.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const BLUE_CHIP_PATH='providers/marketstack/europe-blue-chip-members.json';
export const SCHEMA='vu-europe-blue-chip-members-1';
export const EUROPE_SCOPE='EUROPE_INDEX_MEMBER';
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=v=>sha(JSON.stringify(v));
const ISIN=/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/** Handelsplaetze der Aufnahme: Marketstack-Suffix, Notierungswaehrung, Land.
 * London notiert in Pence (GBX): currency GBX, Umrechnung GBP = GBX / 100. */
export const EUROPE_VENUES=Object.freeze({
 XPAR:{suffix:'PA',currency:'EUR',country:'FR'},XAMS:{suffix:'AS',currency:'EUR',country:'NL'},XBRU:{suffix:'BR',currency:'EUR',country:'BE'},
 XMAD:{suffix:'MC',currency:'EUR',country:'ES'},XMIL:{suffix:'MI',currency:'EUR',country:'IT'},XSWX:{suffix:'SW',currency:'CHF',country:'CH'},
 XWBO:{suffix:'VI',currency:'EUR',country:'AT'},XSTO:{suffix:'ST',currency:'SEK',country:'SE'},XCSE:{suffix:'CO',currency:'DKK',country:'DK'},
 XHEL:{suffix:'HE',currency:'EUR',country:'FI'},XOSL:{suffix:'OL',currency:'NOK',country:'NO'},XLIS:{suffix:'LS',currency:'EUR',country:'PT'},
 XLON:{suffix:'L',currency:'GBX',country:'GB',quoteUnitScale:{unit:'GBX',currency:'GBP',divisor:100}},
 XETR:{suffix:'DE',currency:'EUR',country:'DE'}});
const MIC_OF_SUFFIX=Object.fromEntries(Object.entries(EUROPE_VENUES).map(([m,v])=>[v.suffix,m]));
/** Nicht bedient: Euronext Dublin liefert bei Marketstack keine Schlusskurse
 * (Probe 20.12.2026: /eod fuer KRZ.IR 0 Zeilen, RY4C.IR HTTP 422), Warschau
 * fuehrt Marketstack nicht (endpoint-coverage.json). */
export const UNSERVED_VENUES=Object.freeze({XDUB:'MARKETSTACK_NO_EOD_FOR_EURONEXT_DUBLIN',XWAR:'MARKETSTACK_VENUE_NOT_COVERED'});

/** Indizes: Wikipedia-Seite, Tabelle (Spaltenkoepfe), Handelsplatz, Sollgroesse. */
export const EUROPE_INDEXES=Object.freeze({
 'EURO STOXX 50':{page:'EURO_STOXX_50',name:'name',ticker:'ticker',mic:null,size:50},
 'CAC 40':{page:'CAC_40',name:'company',ticker:'ticker',mic:'XPAR',size:40},
 'AEX':{page:'AEX_index',name:'company',ticker:'ticker',mic:'XAMS',size:25},
 'BEL 20':{page:'BEL_20',name:'company',ticker:'ticker',mic:'XBRU',size:20},
 'IBEX 35':{page:'IBEX_35',name:'company',ticker:'ticker',mic:'XMAD',size:35},
 'FTSEMIB':{page:'FTSE_MIB',name:'company',ticker:'ticker',mic:'XMIL',size:40},
 'SMI':{page:'Swiss_Market_Index',name:'name',ticker:'ticker',mic:'XSWX',size:20},
 'ATX':{page:'Austrian_Traded_Index',name:'company',ticker:null,mic:'XWBO',size:20},
 'OMXS30':{page:'OMX_Stockholm_30',name:'company',ticker:'ticker',mic:'XSTO',size:30},
 'OMXC25':{page:'OMX_Copenhagen_25',name:'company',ticker:'ticker',mic:'XCSE',size:25},
 'OMXH25':{page:'OMX_Helsinki_25',name:'company',ticker:'ticker',mic:'XHEL',size:25},
 'OBX':{page:'OBX_Index',name:'company',ticker:'ticker',mic:'XOSL',size:25},
 'PSI':{page:'PSI-20',name:'company',ticker:'ticker',mic:'XLIS',size:null},
 'ISEQ 20':{page:'ISEQ_20',name:'company',ticker:'mnem',mic:'XDUB',size:20},
 'FTSE 100':{page:'FTSE_100_Index',name:'company',ticker:'ticker',mic:'XLON',size:100}});

/** Gepruefte Zuordnungen, wo die Tabelle kein Symbol fuehrt oder das Anbietersymbol
 * abweicht (Probe 20.12.2026, Marketstack-ISIN = Mitglieds-ISIN). Schluessel: Index|Name. */
export const SYMBOL_OVERRIDES=Object.freeze({
 'ATX|Erste Bank':'EBS.VI','ATX|Verbund':'VER.VI','ATX|OMV':'OMV.VI','ATX|BAWAG':'BG.VI','ATX|Andritz':'ANDR.VI','ATX|Wienerberger':'WIE.VI',
 'ATX|Voestalpine':'VOE.VI','ATX|Raiffeisen International':'RBI.VI','ATX|Porr':'POS.VI','ATX|CA Immo':'CAI.VI','ATX|EVN Group':'EVN.VI','ATX|AT&S':'ATS.VI',
 'ATX|Austrian Post':'POST.VI','ATX|Vienna Insurance Group':'VIG.VI','ATX|Lenzing':'LNZ.VI','ATX|Uniqa Insurance Group':'UQA.VI',
 'ATX|Schoeller-Bleckmann Oilfield Equipment':'SBO.VI','ATX|Immofinanz':'IIA.VI','ATX|Strabag':'STR.VI','ATX|Do & Co':'DOC.VI',
 // Anbietersymbol weicht vom Tabellenticker ab (Probe: ISIN beim Anbieter = Mitglieds-ISIN).
 'OMXC25|AL Sydbank':'SYDB.CO','SMI|Roche Holding AG':'ROG.SW','FTSE 100|Standard Life':'PHNX.L','OMXH25|Hiab':'CGCBV.HE','BEL 20|Aperam':'APAM.AS'});
/** Gepruefte ISIN je Anbietersymbol, wo weder die Tabelle noch der Anbieter eine
 * ISIN nennt (Stammaktie bzw. die im Index gefuehrte Gattung; jede ISIN wird ueber
 * GLEIF gegen den Emittenten gebunden). */
export const ISIN_OVERRIDES=Object.freeze({
 'RACE.MI':'NL0011585146','VOLV-B.ST':'SE0000115446','NDA-FI.HE':'FI4000297767','NDA-SE.ST':'FI4000297767','ML.PA':'FR001400AJ45','NSIS-B.CO':'DK0060336014',
 'KESKOB.HE':'FI0009000202','EDV.L':'GB00BL6K5J42','ICG.L':'GB00BYT1DJ19','MT.AS':'LU1598757687','NDA.CO':'FI4000297767','STLAP.PA':'NL00150001Q9','STMMI.MI':'NL0000226223',
 'ABB.ST':'CH0012221716','AZN.ST':'GB0009895292','REN.AS':'GB00B2B0DG97','SHELL.AS':'GB00BP6MXD84'});

// ---- Wikitext-Tabellen ----------------------------------------------------
export function wikiTables(text){
 const out=[];let i=0;
 for(;;){const a=text.indexOf('{|',i);if(a<0)break;let depth=0,j=a;
  while(j<text.length){if(text.startsWith('{|',j)){depth++;j+=2;continue;}if(text.startsWith('|}',j)){depth--;j+=2;if(!depth)break;continue;}j++;}
  out.push(text.slice(a,j));i=j;}
 return out;
}
function cells(line){
 const s=line.trim(),parts=s.startsWith('!')?s.slice(1).split(/!!|\|\|/):s.slice(1).split('||');
 return parts.map(p=>{let m=p.match(/^\s*(?:[a-z-]+\s*=\s*"[^"]*"\s*)+\|([\s\S]*)$/);if(m)return m[1].trim();
  m=p.match(/^\s*(?:scope|style|rowspan|colspan|width|align)[^|[]*\|([\s\S]*)$/);return (m?m[1]:p).trim();});
}
export function parseTable(tab){
 const rows=[];let cur=[],header=[];
 for(const line of tab.split('\n').slice(1)){const s=line.trim();
  if(s.startsWith('|-')||s.startsWith('|}')){if(cur.length)rows.push(cur);cur=[];continue;}
  if(s.startsWith('|+'))continue;
  if(s.startsWith('!')){header.push(...cells(s));continue;}
  if(s.startsWith('|'))cur.push(...cells(s));else if(cur.length)cur[cur.length-1]+=' '+s;}
 if(cur.length)rows.push(cur);
 return {header,rows};
}
const clean=x=>String(x??'').replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g,'').replace(/\{\{(?:flag|flagicon)[^}]*\}\}/gi,'').trim();
export function linkText(x){
 const ill=x.match(/\{\{ill\|([^|}]+)(?:\|lt=([^|}]+))?[^}]*\}\}/);if(ill)return (ill[2]||ill[1]).trim();
 const m=x.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);if(m)return (m[2]||m[1]).trim();
 return x.replace(/<[^>]+>|''+/g,'').trim();
}
const isinIn=x=>(String(x).match(/\b([A-Z]{2}[A-Z0-9]{9}[0-9])\b/)||[])[1]||null;

/** Marketstack-Symbol aus der Tickerzelle (Yahoo-artige Suffixe wie bei Marketstack). */
export function providerSymbol(raw,mic){
 if(!raw)return null;const venue=EUROPE_VENUES[mic];if(!venue)return null;
 const tpl=raw.match(/\{\{[^|}]+\|(?:[A-Z]{3}\d+\|)?([^|}]+)/);
 let base;
 if(tpl)base=tpl[1].trim();
 else{const m=raw.match(/([A-Z0-9][A-Z0-9.\- ]*\.[A-Z]{1,2})\]?\s*$/);if(m&&MIC_OF_SUFFIX[m[1].split('.').pop()])return m[1].replace(/^[A-Z]{2}[A-Z0-9]{9}\d /,'').replace(/ /g,'-');base=raw.replace(/\[[^ ]+ /,'').replace(/[[\]]/g,'').trim();}
 base=base.replace(/^[A-Z]{2}[A-Z0-9]{9}\d-/,'').replace(/ /g,'-');if(mic==='XLON')base=base.replace(/\.$/,'').replace(/\./g,'-');
 return base+'.'+venue.suffix;
}

/** Zeilen eines Index aus dem Wikitext: Name, Symbol, ISIN (falls in der Tabelle), MIC. */
export function indexRows(index,text){
 const spec=EUROPE_INDEXES[index];
 const tables=wikiTables(text).map(parseTable).map(t=>({...t,h:t.header.map(x=>clean(x).toLowerCase().replace(/^\|/,''))}));
 const t=tables.find(t=>t.h.some(x=>x.includes(spec.name))&&(!spec.ticker||t.h.some(x=>x.includes(spec.ticker)))&&t.rows.length>=Math.min(15,spec.size||15)&&t.rows.length<=(spec.size||40)+2&&!t.h.some(x=>x.includes('period in')));
 if(!t)throw Error('INDEX_TABLE_NOT_FOUND:'+index);
 const ni=t.h.findIndex(x=>x.includes(spec.name)),ti=spec.ticker?t.h.findIndex(x=>x.includes(spec.ticker)):-1;
 return t.rows.filter(r=>r.length>ni).map(r=>{
  const name=linkText(clean(r[ni])).replace(/ \(company\)$/,''),rawTicker=ti>=0?clean(r[ti]):null;let mic=spec.mic,symbol;
  if(SYMBOL_OVERRIDES[index+'|'+name]){symbol=SYMBOL_OVERRIDES[index+'|'+name];mic=MIC_OF_SUFFIX[symbol.split('.').pop()];}
  else if(!spec.mic){symbol=rawTicker;mic=MIC_OF_SUFFIX[String(rawTicker).split('.').pop()]||null;}
  else symbol=providerSymbol(rawTicker,mic);
  return {index,name,localTicker:rawTicker?linkText(rawTicker).replace(/\{\{[^}]*\|([^|}]+)\}\}/,'$1'):null,symbol,mic,isin:isinIn(r.join(' '))};
 });
}

// ---- Emittent und Auswahl der Notierung -------------------------------------
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&amp;/g,'&');
const STOP=new Set(['the','plc','ag','sa','se','nv','asa','ab','oyj','abp','spa','s','p','a','group','holding','holdings','company','international','de','la','of','and','&','co','corp','corporation','ltd','limited','bank','a/s','as','n','v','sgps','gruppen','oy','inc']);
const tokens=s=>norm(s).split(/[^a-z0-9]+/).filter(w=>w.length>1&&!STOP.has(w));
/** Namensabgleich Indextabelle gegen GLEIF/Anbieter: ein gemeinsames Wort (>=3 Zeichen) oder Praefix. */
export function namesAgree(a,...others){
 const ta=tokens(a);if(!ta.length)return false;
 return others.filter(Boolean).some(o=>{const tb=tokens(o),ja=ta.join(''),jb=tb.join('');
  return ta.some(x=>x.length>=3&&tb.some(y=>y===x||y.startsWith(x)||x.startsWith(y)&&y.length>=3))||ja&&jb&&(ja.startsWith(jb.slice(0,5))||jb.startsWith(ja.slice(0,5)));});
}

/** Abkuerzung als Indexname (GBL, WDP, SEB): Anfangsbuchstaben aller Woerter des Emittentennamens. */
export function acronymAgrees(short,long){const a=norm(short).replace(/[^a-z0-9]/g,'');if(a.length<2||a.length>5)return false;
 const words=norm(long).split(/[^a-z0-9]+/).filter(Boolean);return words.map(w=>w[0]).join('').startsWith(a);}
/** Gesichtete Namenspaare, die keine Wortregel trifft (Kunstname bzw. Kurzname). */
export const REVIEWED_NAMES=Object.freeze({ES0148396007:'Inditex = Industria de Diseno Textil, S.A.',GB00BKFB1C65:'M&G = M&G plc',DK0060336014:'Novonesis = Novozymes A/S (Umfirmierung 2024)'});
/** GLEIF ordnet diese ISINs keinem LEI zu, und die exakte Namenssuche trifft nicht
 * (Umfirmierung oder Rechtsform im Namen). Gesichtet 20.12.2026 an GLEIF
 * (Name bzw. frueherer Name = Emittent der Indexzeile, Sitzland = ISIN-Land). */
export const ISSUER_LEI_REVIEW=Object.freeze({
 FI0009000277:{lei:'549300EW2KM4KROKQV31',reason:'Tieto Oyj, frueher Tietoevry Oyj'},
 FI0009005870:{lei:'549300EF0CDEQZBMA096',reason:'Konecranes Oyj'},
 FI4000312251:{lei:'7437007YPUOQZ8OV1R42',reason:'Lumo Kodit Oyj, frueher Kojamo Oyj'},
 SE0000103699:{lei:'549300WJFW6ILNI4TA80',reason:'Hexagon Aktiebolag'},
 SE0000112385:{lei:'549300ZHO4JCQQI13M69',reason:'SAAB Aktiebolag'},
 SE0011166610:{lei:'213800T8PC8Q4FYJZR07',reason:'Atlas Copco Aktiebolag'},
 IE0002424939:{lei:'213800UPS1QEE4TD3T45',reason:'DCC Energy plc, frueher DCC plc'},
 ES0105046009:{lei:'959800R7QMXKF0NFMT29',reason:'Aena S.M.E., S.A.'},
 DK0010219153:{lei:'213800QRC7LNX935OZ09',reason:'Rockwool A/S'},
 NL0015435975:{lei:'213800ED5AN2J56N6Z02',reason:'Davide Campari-Milano N.V.'},
 FI0009013429:{lei:'5493002B0GOVF42KWX33',reason:'Hiab Oyj, frueher Cargotec Oyj'}});
/** Veraltete ISIN in der Indextabelle (Zusammenlegung der Aktiengattungen). */
export const WIKI_ISIN_CORRECTIONS=Object.freeze({'AEX|Unilever':{isin:'GB00BVZK7T90',reason:'Unilever N.V. (NL0000388619) 2020 in Unilever PLC aufgegangen; Euronext-Amsterdam-Linie UNA ist die PLC-Aktie'}});

/** Bevorzugte Notierung einer ISIN: Land der ISIN, sonst GLEIF-Sitzland, sonst erste. */
export function preferListing(listings,isin,issuerCountry){
 const usable=listings.filter(l=>EUROPE_VENUES[l.mic]&&l.symbol);if(!usable.length)return null;
 return usable.find(l=>EUROPE_VENUES[l.mic].country===isin.slice(0,2))||usable.find(l=>EUROPE_VENUES[l.mic].country===issuerCountry)||usable[0];
}

function gleifRecord(d,isin,basis){
 const a=d.attributes||{},e=a.entity||{},r=a.registration||{},j=typeof e.jurisdiction==='string'?e.jurisdiction:null;
 return {lei:a.lei||d.id,isin,legalName:e.legalName?.name??null,jurisdiction:j,country:j?j.slice(0,2).toUpperCase():(e.legalAddress?.country??null),legalAddressCountry:e.legalAddress?.country??null,entityStatus:e.status??null,registrationStatus:r.status??null,otherNames:(e.otherNames||[]).map(n=>n?.name).filter(Boolean),headquartersCountry:e.headquartersAddress?.country??null,category:e.category??null,basis};
}
const legalKey=s=>norm(s).replace(/[^a-z0-9]+/g,' ').trim();
/** GLEIF fuehrt nicht jede ISIN (ANNA-Zuordnung fehlt, v. a. FI, SE, LU, BM). Dann:
 * Volltextsuche nach dem Anbieternamen im Land der ISIN; genau ein aktiver Eintrag,
 * dessen rechtlicher Name dem Anbieternamen exakt entspricht (ohne Satzzeichen/Gross-
 * Kleinschreibung). Basis GLEIF_NAME_SEARCH_EXACT. */
async function gleifByName(fetchImpl,sleep,isin,names){
 for(const name of names.filter(Boolean)){
  const url='https://api.gleif.org/api/v1/lei-records?filter%5Bfulltext%5D='+encodeURIComponent(name)+'&filter%5Bentity.legalAddress.country%5D='+isin.slice(0,2)+'&page%5Bsize%5D=50';
  const res=await fetchImpl(url,{headers:{accept:'application/vnd.api+json'}});await sleep(150);if(!res.ok)continue;
  const data=(await res.json())?.data||[],want=legalKey(name),hits=data.filter(d=>legalKey(d.attributes?.entity?.legalName?.name)===want&&d.attributes?.entity?.status==='ACTIVE');
  if(hits.length===1)return gleifRecord(hits[0],isin,'GLEIF_NAME_SEARCH_EXACT');
 }
 return null;
}
async function gleifByLei(fetchImpl,sleep,isin,review){
 const res=await fetchImpl('https://api.gleif.org/api/v1/lei-records/'+review.lei,{headers:{accept:'application/vnd.api+json'}});await sleep(150);
 if(!res.ok)return null;const d=(await res.json())?.data;if(!d||d.attributes?.entity?.status!=='ACTIVE')return null;
 return {...gleifRecord(d,isin,'GLEIF_LEI_REVIEWED'),review:review.reason};
}
async function gleif(fetchImpl,sleep,isin,names=[]){
 const r=await gleifByIsin(fetchImpl,sleep,isin);if(r.status!=='NO_LEI_FOR_ISIN')return r;
 const rec=ISSUER_LEI_REVIEW[isin]?await gleifByLei(fetchImpl,sleep,isin,ISSUER_LEI_REVIEW[isin]):await gleifByName(fetchImpl,sleep,isin,names);if(!rec)return r;
 if(!/^[A-Z0-9]{20}$/.test(rec.lei||'')||!rec.legalName||!/^[A-Z]{2}$/.test(rec.country||''))return {status:'GLEIF_RECORD_INCOMPLETE'};
 return {status:'RESOLVED',...rec,recordSha256:hash(rec)};
}
async function gleifByIsin(fetchImpl,sleep,isin){
 for(let attempt=0;;attempt++){const res=await fetchImpl('https://api.gleif.org/api/v1/lei-records?filter%5Bisin%5D='+encodeURIComponent(isin),{headers:{accept:'application/vnd.api+json'}});
  if(res.ok){const body=await res.json(),data=Array.isArray(body?.data)?body.data:[];await sleep(150);
   if(data.length!==1)return {status:data.length?'AMBIGUOUS_LEI':'NO_LEI_FOR_ISIN'};
   const a=data[0].attributes||{},e=a.entity||{},r=a.registration||{},j=typeof e.jurisdiction==='string'?e.jurisdiction:null;
   const rec={lei:a.lei||data[0].id,isin,legalName:e.legalName?.name??null,jurisdiction:j,country:j?j.slice(0,2).toUpperCase():(e.legalAddress?.country??null),legalAddressCountry:e.legalAddress?.country??null,entityStatus:e.status??null,registrationStatus:r.status??null,otherNames:(e.otherNames||[]).map(n=>n?.name).filter(Boolean),headquartersCountry:e.headquartersAddress?.country??null,category:e.category??null,basis:'GLEIF_ISIN_LEI_MAPPING'};
   if(!/^[A-Z0-9]{20}$/.test(rec.lei||'')||!rec.legalName||!/^[A-Z]{2}$/.test(rec.country||''))return {status:'GLEIF_RECORD_INCOMPLETE'};
   if(rec.entityStatus!=='ACTIVE')return {status:'ISSUER_NOT_ACTIVE'};
   return {status:'RESOLVED',...rec,recordSha256:hash(rec)};}
  if(attempt>=2||res.status<500&&res.status!==429)throw Error('GLEIF_REQUEST_FAILED:'+isin+':'+res.status);await sleep(2000*(attempt+1));}
}

/** Baut die Mitgliederdatei. pages: {index:{text,url,retrievedAt}}; providerMetadata:
 * {symbol:{isin,mic,name}} aus der Marketstack-Probe; catalog: veroeffentlichter Europa-Katalog. */
export async function resolveBlueChips({pages,providerMetadata={},providerMetadataSource=null,catalog,fetchImpl=globalThis.fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),now=new Date().toISOString()}){
 const bySymbol=new Map(),byIsin=new Map();
 for(const s of catalog.securities){const l=s.listings[0];bySymbol.set(l.providerSymbol,s);bySymbol.set(l.ticker,s);byIsin.set(s.isin,s);}
 const sources=[],rows=[],problems=[];
 for(const index of Object.keys(EUROPE_INDEXES)){
  const page=pages[index];if(!page)throw Error('INDEX_PAGE_REQUIRED:'+index);
  const list=indexRows(index,page.text),size=EUROPE_INDEXES[index].size;
  if(size&&list.length!==size)problems.push({index,reason:'INDEX_SIZE_MISMATCH',rows:list.length,expected:size});
  sources.push({index,url:page.url,sha256:sha(Buffer.from(page.text)),retrievedAt:page.retrievedAt,rows:list.length,expectedSize:size,kind:'WIKIPEDIA_CONSTITUENT_TABLE_CROSSCHECKED'});
  for(const r of list){
   const meta=providerMetadata[r.symbol],pub=bySymbol.get(r.symbol);
   let isin=r.isin,isinBasis='WIKIPEDIA_TABLE';
   const fix=WIKI_ISIN_CORRECTIONS[index+'|'+r.name];if(fix){isin=fix.isin;isinBasis='REVIEWED_WIKIPEDIA_ISIN_CORRECTION';}
   if(!isin&&pub){isin=pub.isin;isinBasis='PUBLISHED_EUROPE_CATALOG';}
   if(!isin&&meta?.isin&&(!meta.mic||meta.mic===r.mic)){isin=meta.isin;isinBasis='MARKETSTACK_TICKER_METADATA';}
   if(!isin&&ISIN_OVERRIDES[r.symbol]){isin=ISIN_OVERRIDES[r.symbol];isinBasis='REVIEWED_ISSUER_ISIN';}
   if(r.isin&&meta?.isin&&meta.isin!==r.isin)problems.push({index,name:r.name,reason:'WIKIPEDIA_ISIN_DIFFERS_FROM_PROVIDER',wikipedia:r.isin,provider:meta.isin,symbol:r.symbol});
   rows.push({...r,isin,isinBasis,providerName:meta?.name??null,providerIsin:meta?.isin??null});
  }
  // Dieselbe Wikipedia-ISIN an zwei Zeilen eines Index mit verschiedenen Symbolen
  // (BEL 20: Solvay mit der ISIN von Sofina) ist ein Tabellenfehler: dann gilt die
  // Anbieter-ISIN des Symbols.
  const own=rows.filter(x=>x.index===index&&x.isinBasis==='WIKIPEDIA_TABLE');
  for(const x of own)if(x.providerIsin&&x.providerIsin!==x.isin&&own.some(y=>y!==x&&y.isin===x.isin&&y.symbol!==x.symbol&&y.providerIsin===x.isin)){x.isin=x.providerIsin;x.isinBasis='MARKETSTACK_TICKER_METADATA_WIKIPEDIA_DUPLICATE';}
 }
 // Je ISIN: alle Indizes, alle Notierungen; Emittent ueber GLEIF.
 const groups=new Map();
 for(const r of rows){if(!r.isin||!ISIN.test(r.isin)){problems.push({index:r.index,name:r.name,symbol:r.symbol,reason:'ISIN_UNRESOLVED'});continue;}
  const g=groups.get(r.isin)||{isin:r.isin,names:[],indexes:[],listings:[],isinBases:[]};g.names.push(r.name);if(!g.indexes.includes(r.index))g.indexes.push(r.index);
  if(!g.listings.some(l=>l.symbol===r.symbol))g.listings.push({symbol:r.symbol,mic:r.mic,providerIsin:r.providerIsin,providerName:r.providerName});g.isinBases.push(r.isinBasis);groups.set(r.isin,g);}
 const members=[];
 for(const g of [...groups.values()].sort((a,b)=>a.isin<b.isin?-1:1)){
  const pub=byIsin.get(g.isin),indexes=g.indexes;
  if(pub){members.push({isin:g.isin,name:g.names[0],indexes,scope:EUROPE_SCOPE,published:pub.securityId,resolution:'PUBLISHED'});continue;}
  const issuer=await gleif(fetchImpl,sleep,g.isin,[...g.listings.map(l=>l.providerName),...g.names]),country=issuer.status==='RESOLVED'?issuer.country:null;
  const pick=preferListing(g.listings.filter(l=>!UNSERVED_VENUES[l.mic]),g.isin,country);
  const m={isin:g.isin,name:g.names[0],indexes,scope:EUROPE_SCOPE,isinBasis:[...new Set(g.isinBases)],otherListings:g.listings.filter(l=>l!==pick).map(l=>({symbol:l.symbol,mic:l.mic}))};
  if(!pick){m.resolution=g.listings.some(l=>UNSERVED_VENUES[l.mic])?UNSERVED_VENUES[g.listings[0].mic]:'NO_SERVED_LISTING';members.push(m);continue;}
  const venue=EUROPE_VENUES[pick.mic];
  m.listing={mic:pick.mic,providerSymbol:pick.symbol,currency:venue.currency,...(venue.quoteUnitScale?{quoteUnitScale:venue.quoteUnitScale}:{}),providerIsin:pick.providerIsin??null,providerName:pick.providerName??null};
  if(issuer.status!=='RESOLVED'){m.resolution='GLEIF_'+issuer.status;members.push(m);continue;}
  const {status,...rest}=issuer;m.issuer=rest;
  const agrees=n=>namesAgree(n,issuer.legalName,...issuer.otherNames)||acronymAgrees(n,issuer.legalName)||!!REVIEWED_NAMES[g.isin];
  m.nameCheck=agrees(g.names[0])?'AGREES':'REVIEW';
  // Bindung des Anbietersymbols: gleiche ISIN; sonst (Anbieter ohne ISIN oder mit
  // veralteter ISIN nach Zusammenlegung/Sitzverlegung) Name des Anbieters = GLEIF-Emittent.
  const providerNameAgrees=!!pick.providerName&&(namesAgree(pick.providerName,issuer.legalName,...issuer.otherNames)||acronymAgrees(pick.providerName,issuer.legalName)||!!REVIEWED_NAMES[g.isin]);
  m.listing.binding=pick.providerIsin===g.isin?'PROVIDER_ISIN_MATCH':!pick.providerIsin?'PROVIDER_NO_ISIN_NAME_MATCH':'PROVIDER_PREVIOUS_ISIN_NAME_MATCH';
  m.resolution=m.nameCheck!=='AGREES'?'NAME_REVIEW_REQUIRED':m.listing.binding!=='PROVIDER_ISIN_MATCH'&&!providerNameAgrees?'PROVIDER_BINDING_UNPROVEN':'RESOLVED';
  members.push(m);
 }
 const counts=Object.fromEntries(Object.keys(EUROPE_INDEXES).map(i=>[i,members.filter(m=>m.indexes.includes(i)).length]));
 return {schema:SCHEMA,asOf:now.slice(0,10),description:'Mitglieder der europaeischen Leitindizes (EURO STOXX 50 und nationale Leitindizes) je ISIN. Eingang der Europa-Aufnahme ausserhalb von Xetra (Scope EUROPE_INDEX_MEMBER) und der Index-Kennzeichnung im Europa-Katalog. Owner 20.12.2026: die grossen deutschen und europaeischen Indizes sollen gefuellt sein; Kursquelle bleibt Marketstack.',
  rule:'Zusammensetzung aus der Wikipedia-Indextabelle (gegengeprueft: Sollgroesse, ISIN aus Tabelle/Katalog/Anbieter, GLEIF-Emittent mit Namensabgleich); eine Notierung je ISIN (Land der ISIN, sonst GLEIF-Land, sonst erste Notierung); Euronext Dublin und Warschau liefert Marketstack nicht',
  venues:EUROPE_VENUES,unservedVenues:UNSERVED_VENUES,sources,counts,problems,
  providerMetadata:{kind:'MARKETSTACK_TICKER_METADATA',symbols:Object.keys(providerMetadata).length,sha256:hash(providerMetadata),source:providerMetadataSource,note:'Anbieter-ISIN, MIC und Name je Symbol aus authentifizierten /tickers-Abfragen; die Aufnahme prueft jede Bindung im eigenen Lauf erneut'},
  gleif:{api:'https://api.gleif.org/api/v1/lei-records?filter[isin]=',license:'CC0 1.0 (GLEIF Golden Copy)',retrievedAt:now},
  members,resolved:members.filter(m=>m.resolution==='RESOLVED').length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
 if(!args.out)throw Error('EXPLICIT_OUTPUT_REQUIRED');
 const pages={},now=new Date().toISOString();
 for(const [index,spec] of Object.entries(EUROPE_INDEXES)){
  const url='https://en.wikipedia.org/w/index.php?title='+spec.page+'&action=raw';
  const text=args.wikiDir?await readFile(join(args.wikiDir,spec.page+'.txt'),'utf8'):await (await fetch(url,{headers:{'user-agent':'VU-research-index-check/1.0'}})).text();
  pages[index]={text,url,retrievedAt:args.wikiRetrievedAt||now};
 }
 const providerMetadata=args.providerMetadata?JSON.parse(await readFile(args.providerMetadata,'utf8')):{};
 const catalog=JSON.parse(await readFile(args.catalog||'discover/data/europe/catalog.json','utf8'));
 const out=await resolveBlueChips({pages,providerMetadata,providerMetadataSource:args.providerMetadataSource??null,catalog,now});
 await writeFile(args.out,JSON.stringify(out,null,1)+'\n');
 console.log(JSON.stringify({members:out.members.length,resolved:out.resolved,counts:out.counts,byResolution:out.members.reduce((a,m)=>(a[m.resolution]=(a[m.resolution]||0)+1,a),{}),problems:out.problems.length}));
}
