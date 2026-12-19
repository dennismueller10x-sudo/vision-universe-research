/** Europa-Logos aus der zentralen Logo-Pipeline in den Europa-Katalog (Owner 19.12.2026:
 * „Logos wie bei den US-Aktien“). Keine Anbieter-Anfrage, kein Bild von hier: nur Logos,
 * die die zentrale Pipeline (scripts/discover/build-company-logos.mjs) mit Emittentenbindung
 * (ISIN, LEI, securityId) erzeugt hat und die gesichtet live sind (discover/logos/index.json).
 *
 *   node scripts/marketstack/europe-discover-publication.mjs logos --out discover/data/europe
 *
 * Reihenfolge je Titel: eigenes Logo der Hauptnotierung (SIE.DE) mit passender Bindung, sonst
 * das bisher geprüfte zentrale Logo (z. B. SAP über die exakte Emittentenzuordnung), sonst Initiale.
 * Ändert nur `logo` je Titel, `manifest.logos` und die Hash-Bindung des Katalogs. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve,dirname} from 'node:path';
const require=createRequire(import.meta.url),Isolation=require('../../core/europe-publication-isolation.js');
const sha=b=>createHash('sha256').update(b).digest('hex');
export const EUROPE_LOGO_VERSION='europe-central-logo-binding-2';

/** Reine Zuordnung: neues `logo` je Titel aus Katalog, index.json und credits.json. */
export function assignEuropeLogos(catalog,index,credits,assetOf){
  const files=index.files||{},rows=[];
  for(const s of catalog.securities){
    const l=s.listings.find(x=>x.listingId===s.primaryListingId)||s.listings[0],before=s.logo||{},key=l&&l.ticker,c=key&&credits[key],b=c&&c.europeIssuer;
    const own=Boolean(key&&files[key]&&c&&!c.pending&&b&&b.securityId===s.securityId&&b.isin===s.isin&&b.companyId===s.companyId&&assetOf(key));
    const kept=!own&&before.status==='LOGO_VALID'&&before.key&&files[before.key]&&assetOf(before.key);
    const base={companyId:s.companyId,initial:before.initial||String(s.name||'?').trim().charAt(0).toUpperCase(),issuerCountry:before.issuerCountry||l?.identityAdmission?.issuerCountry||l?.country||null,blocksIdentity:false};
    let logo;
    if(own)logo={...base,status:'LOGO_VALID',key,reason:null,source:c.source,evidenceRef:EUROPE_LOGO_VERSION+':'+key+':'+c.sha1,issuerBinding:{securityId:b.securityId,isin:b.isin,companyId:b.companyId}};
    else if(kept)logo={...before};
    else if(before.status&&before.status!=='LOGO_VALID')logo={...before};
    else logo={...base,status:'LOGO_FALLBACK',key:null,reason:'NO_REVIEWED_CENTRAL_ISSUER_LOGO',evidenceRef:before.evidenceRef||null};
    s.logo=logo;
    rows.push({securityId:s.securityId,ticker:key,before:before.status||null,beforeKey:before.key||null,status:logo.status,key:logo.key});
  }
  return rows;
}

export async function applyEuropeLogos({root=process.cwd(),out}={}){
  if(!out)throw Error('EXPLICIT_OUTPUT_REQUIRED');
  const output=resolve(out);if(output.startsWith(resolve(root)+'/')&&output!==resolve(root,'discover/data/europe'))throw Error('OWNED_OUTPUT_PATH_REQUIRED');
  const dir=join(root,'discover/data/europe'),manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
  const catalogBytes=await readFile(join(root,manifest.catalog.url.slice(1)));
  if(sha(catalogBytes)!==manifest.catalog.sha256)throw Error('PUBLISHED_ARTIFACT_HASH_MISMATCH:catalog');
  const catalog=JSON.parse(catalogBytes),index=JSON.parse(await readFile(join(root,'discover/logos/index.json'),'utf8')),credits=JSON.parse(await readFile(join(root,'discover/logos/credits.json'),'utf8')).credits||{};
  const assets=new Map();
  for(const [key,path] of Object.entries(index.files||{})){
    if(!/^files\/[A-Za-z0-9._-]+\.png$/.test(path))continue;
    try{const b=await readFile(join(root,'discover/logos',path));if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))assets.set(key,{path:'/discover/logos/'+path,sha256:sha(b),bytes:b.length});}catch(_){/* Datei fehlt: kein Logo */}
  }
  const rows=assignEuropeLogos(catalog,index,credits,key=>assets.get(key));
  const logos={};for(const s of catalog.securities)if(s.logo.status==='LOGO_VALID'&&s.logo.key&&assets.has(s.logo.key))logos[s.logo.key]=assets.get(s.logo.key);
  Isolation.verify(manifest,catalog,sha);
  const nextBytes=JSON.stringify(catalog)+'\n',changed=nextBytes!==catalogBytes.toString('utf8')||JSON.stringify(logos)!==JSON.stringify(manifest.logos||{});
  const summary={securities:rows.length,withLogo:rows.filter(r=>r.status==='LOGO_VALID').length,before:rows.filter(r=>r.before==='LOGO_VALID').length,own:rows.filter(r=>r.status==='LOGO_VALID'&&r.key===r.ticker).length,changed};
  if(!changed)return summary;
  async function emit(name,data){const bytes=typeof data==='string'?data:JSON.stringify(data)+'\n',path=join(output,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes);return{url:'/discover/data/europe/'+name,sha256:sha(bytes),bytes:Buffer.byteLength(bytes)};}
  manifest.catalog=await emit('catalog.json',nextBytes);manifest.logos=logos;
  manifest.logoBinding={version:EUROPE_LOGO_VERSION,source:'/discover/logos/index.json',withLogo:summary.withLogo};
  await emit('manifest.json',manifest);
  return summary;
}
