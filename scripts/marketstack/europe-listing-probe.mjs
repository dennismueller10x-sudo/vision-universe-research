/** Einmalige Symbol-Probe fuer die Europa-Erweiterung (20.12.2026, Owner:
 * "Die grossen deutschen und europaeischen Indizes sollten unbedingt gefuellt sein").
 *
 * Fragt je Handelsplatz das Marketstack-Tickerverzeichnis ab (/exchanges/{mic}/tickers,
 * 1 Credit je Seite) und fuer benannte Symbole die Ticker-Metadaten (/tickers/{symbol},
 * 1 Credit) sowie eine kurze /eod-Spanne (1 Credit). Schreibt nur Verzeichnis- und
 * Metadatenzeilen (Symbol, Name, ISIN, Waehrung), keine Kurse. Nie auf main, nie committet.
 *
 *   node scripts/marketstack/europe-listing-probe.mjs --input <json> --out <json> --privateDir <dir> --maxCredits 400
 * input: {mics:["XPAR",...], tickers:["MC.XPAR",...], eod:["MC.XPAR",...]}
 */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createEuropeBudget} from './europe-credits.mjs';
const require=createRequire(import.meta.url);
const {createAuditAdapter}=require('../../providers/marketstack/audit-adapter.js');

const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
const input=JSON.parse(await readFile(args.input,'utf8')),maxCredits=Number(args.maxCredits||400);
if(!Number.isSafeInteger(maxCredits)||maxCredits<1||maxCredits>1500)throw Error('INVALID_CREDIT_CAP');
await mkdir(args.privateDir,{recursive:true});
const budget=createEuropeBudget(join(args.privateDir,'credits.json'),{maxCredits,targetCredits:maxCredits,hardCap:1500,runId:'europe-listing-probe'});
const api=createAuditAdapter({sharedBudget:budget,maxCredits,maxRequests:1500,maxRetries:1,timeoutMs:90000,cacheTtlMs:0});
const out={generatedAt:new Date().toISOString(),directories:{},tickers:{},eod:{}};
const keep=o=>({symbol:o.normalized.providerTicker,name:o.normalized.name,isin:o.normalized.isin,mic:o.normalized.providerExchange,assetType:o.normalized.assetType,hasEod:o.raw.has_eod??null,currency:o.normalized.currency});
for(const mic of input.mics||[]){
 const r=await api.listExchangeTickers(mic,{maxPages:Number(input.maxPagesPerMic||15),limit:1000});
 out.directories[mic]=r.ok?{ok:true,complete:r.complete,count:(r.data||[]).length,rows:(r.data||[]).map(keep)}:{ok:false,reason:r.reason,status:r.status??null};
 console.log(mic,out.directories[mic].ok,out.directories[mic].count??out.directories[mic].reason);
}
for(const s of input.tickers||[]){
 const r=await api.getTicker(s);
 out.tickers[s]=r.ok?{ok:true,rows:(r.observations||[]).map(o=>({...keep(o),rawKeys:Object.keys(o.raw||{}),stockExchange:o.raw.stock_exchange??null,stockExchanges:o.raw.stock_exchanges??null}))}:{ok:false,reason:r.reason,status:r.status??null};
}
out.search={};
for(const q of input.search||[]){
 const r=await api.searchTicker(q.q,{exchange:q.mic,maxPages:1,limit:50});
 const rows=r.ok?(r.data||[]).map(keep).filter(x=>!/^0P0/.test(x.symbol)):[];const checked=[];
 for(const x of rows.slice(0,q.check??3)){const t=await api.getTicker(x.symbol);checked.push(t.ok?(t.observations||[]).map(keep):[{error:t.status}]);}
 out.search[q.q+'@'+q.mic]={ok:!!r.ok,rows:rows.slice(0,10),checked};
}
const today=new Date().toISOString().slice(0,10),from=new Date(Date.now()-10*86400000).toISOString().slice(0,10);
for(const e of input.eod||[]){
 const [symbol,mic]=e.split('@');
 const r=await api.client.paginate('/eod',{symbols:symbol,...(mic?{exchange:mic}:{}),date_from:from,date_to:today,limit:100},{maxPages:1,cacheTtlMs:0});
 // Keine Kurse: nur Feldnamen, Waehrung, Boerse und Zeilenzahl.
 out.eod[e]=r.ok?{ok:true,rows:(r.data||[]).length,fields:[...new Set((r.data||[]).flatMap(x=>Object.keys(x)))],currencies:[...new Set((r.data||[]).map(x=>x.price_currency??x.currency))],exchanges:[...new Set((r.data||[]).map(x=>x.exchange))],symbols:[...new Set((r.data||[]).map(x=>x.symbol))],dates:(r.data||[]).map(x=>String(x.date).slice(0,10))}:{ok:false,reason:r.reason,status:r.status??null,message:r.message??null};
}
const st=budget.status();budget.close();out.credits=st;
await writeFile(args.out,JSON.stringify(out)+'\n');
console.log(JSON.stringify({credits:st,tickers:Object.fromEntries(Object.entries(out.tickers).map(([k,v])=>[k,v.ok?v.rows.map(r=>r.isin+'|'+r.mic+'|'+r.name).join(';'):v.reason])),eod:out.eod},null,1));
