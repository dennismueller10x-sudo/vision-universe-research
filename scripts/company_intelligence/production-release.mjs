/* Existing R2 consumer bridge, with exact approved manifest and fail-closed Pages staging. */
import {readFileSync,writeFileSync,readdirSync,unlinkSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {approval,approve,approvedForPublication} from './production-approval.mjs';
import {publish,preflight,prefixFor,readAsset} from './public-delivery.mjs';
import {download} from './download-public.mjs';
import {createS3DriverFromEnv} from '../market/storage/s3-driver.mjs';
import {versionConsumerAssets} from './version-consumer-assets.mjs';
import {downloadGood,goodState,goodView,activeNamespace} from './refresh-storage.mjs';
import {eligibilityRollout} from './eligibility-rollout.mjs';
import {safePublicRefresh,refreshConfig} from './refresh-approval.mjs';
import {universeConfig} from './universe-approval.mjs';
import {consumerCacheDriver,saveConsumerCache} from './consumer-release-cache.mjs';
import {withLegacyMissingDiagnosis} from './legacy-restore.mjs';
export async function publishProduction(driver,directory){
 approve(directory);
 const result=await publish(driver,{namespace:approval.namespace,directory});
 if(result.generation!==approval.consumerGeneration)throw Error('PRODUCTION_GENERATION_MISMATCH');
 const key=prefixFor(approval.namespace)+'gate.json';
 if(!await driver.get(key))await setProductionGate(driver,'STAGED');
 return result;
}
export async function setProductionGate(driver,state){
 if(!['AVAILABLE','DISABLED','STAGED'].includes(state))throw Error('INVALID_PRODUCTION_GATE');
 if(state==='AVAILABLE'){
  const namespace=await activeNamespace(driver),good=await goodState(driver,namespace);
  if(good){
   const view=goodView(driver,good.payloadNamespace,good);
   // The existing pinned batch reader validates the manifest once and hash-reads
   // every consumer asset with bounded I/O. Never open the gate on partial proof.
   const output=mkdtempSync(join(tmpdir(),'ci-gate-readback-'));
   try{await download(view,{namespace:good.payloadNamespace,output});}
   finally{rmSync(output,{recursive:true,force:true});}
   if(await activeNamespace(driver)!==namespace||JSON.stringify(await goodState(driver,namespace))!==JSON.stringify(good))throw Error('PRODUCTION_GOOD_CHANGED_DURING_GATE_READBACK');
  }else{
   // Ohne Legacy-GOOD haengt die Freigabe an der festen 7-Tage-Baseline; ist sie abgelaufen, ist die Ursache der fehlende Zeiger.
   await withLegacyMissingDiagnosis(driver,namespace,async()=>{
    const raw=await driver.get(prefixFor(approval.namespace)+'manifest.json');
    if(!raw||!approvedForPublication(JSON.parse(raw)))throw Error('APPROVED_PRODUCTION_POINTER_REQUIRED');
    for(const asset of Object.keys(JSON.parse(raw).assets))await readAsset(driver,{namespace:approval.namespace,asset});
   });
  }
 }
 const key=prefixFor(approval.namespace)+'gate.json',bytes=Buffer.from(JSON.stringify({schema:1,state,generation:approval.consumerGeneration,approvalId:approval.approvalId,changedAt:new Date().toISOString()}));
 await driver.put(key,bytes);const back=await driver.get(key);
 if(!back||!Buffer.from(back).equals(bytes))throw Error('PRODUCTION_GATE_READBACK_FAILED');
 return {status:state,generation:approval.consumerGeneration,privateStateModified:false};
}
export async function verifyProductionConsumer(driver,release){
 const raw=await driver.get(prefixFor(approval.namespace)+'manifest.json');
 if(!raw||!approvedForPublication(JSON.parse(raw)))throw Error('APPROVED_PRODUCTION_POINTER_REQUIRED');
 const manifest=JSON.parse(raw),target=resolve(release,'company-intelligence/data');
 const result=await download(driver,{namespace:approval.namespace,output:target});
 if(result.generation!==approval.consumerGeneration)throw Error('PRODUCTION_GENERATION_MISMATCH');
 preflight(target,manifest);
 writeFileSync(resolve(release,'company-intelligence-delivery.json'),JSON.stringify({...result,approvalId:approval.approvalId,acceptedGeneration:approval.acceptedGeneration,cohortStocks:approval.tickers,issuers:approval.issuers,sourceUsagePolicy:approval.sourceUsagePolicy,checkedAt:new Date().toISOString()})+'\n');
 return result;
}
export async function stageProduction(driver,release,{enabled=approval.deliveryEnabled}={}){
 release=resolve(release);
 const config=resolve(release,'company-intelligence/config');
 // Preparation catalogues and operating configuration have no consumer route.
 if(existsSync(config))for(const f of readdirSync(config))if(f!=='rollout.js')unlinkSync(resolve(config,f));
 if(enabled){
  const raw=await driver.get(prefixFor(approval.namespace)+'gate.json');
  if(!raw)throw Error('PRODUCTION_GATE_MISSING');
  const gate=JSON.parse(raw);
  if(gate.schema!==1||gate.generation!==approval.consumerGeneration||gate.approvalId!==approval.approvalId||!['AVAILABLE','DISABLED','STAGED'].includes(gate.state))throw Error('INVALID_PRODUCTION_GATE');
  if(gate.state!=='AVAILABLE')enabled=false;
 }
 if(!enabled){
  // Delivery-only kill switch: the only consumer (Aktienanalyse, /aktie/) reads the
  // standalone rollout.js; Quant and Discover no longer carry the renderer (13.12.2026).
  // It does not modify repository code.
  for(const path of ['company-intelligence/config/rollout.js']){
   const file=resolve(release,path);if(!existsSync(file))continue;
   const text=readFileSync(file,'utf8'),needle='const config = {stage:1,';
   if(text.includes(needle))writeFileSync(file,text.replace(needle,'const config = {stage:0,productionOff:true,'));
  }
  versionConsumerAssets(release);
  return {status:'PRODUCTION_GATE_CLOSED',privateObjectsRead:0};
 }
 // A healthy rolling GOOD must not depend on the fixed bootstrap remaining
 // younger than the consumer TTL. Legacy is used only until the first GOOD.
 let result;
 const namespace=await activeNamespace(driver);
 const expected=await goodState(driver,namespace);
 if(namespace===universeConfig.consumerNamespace&&!expected)throw Error('VERIFIED_FULL_UNIVERSE_GOOD_REQUIRED');
 const cache=consumerCacheDriver(driver,expected,process.env.CI_PUBLIC_CACHE_DIR);
 const output=resolve(release,'company-intelligence/data');
 const refreshed=await downloadGood(cache.driver,{namespace,output});
 if(refreshed){
  const {good,...publicResult}=refreshed;
  await saveConsumerCache(output,good,process.env.CI_PUBLIC_CACHE_DIR);
  for(const path of ['company-intelligence/config/rollout.js']){
   const file=resolve(release,path);if(!existsSync(file))continue;
   const text=readFileSync(file,'utf8');
   if(!text.includes(approval.consumerGeneration))throw Error('REFRESH_ROLLOUT_BASELINE_MISMATCH');
   writeFileSync(file,good.manifest.scope==='PER_ISSUER_ELIGIBILITY'?eligibilityRollout(text,good.manifest):text.replaceAll(approval.consumerGeneration,good.generation));
  }
  const observedBytes=await driver.get(prefixFor(namespace)+'observed.json');
  const observed=observedBytes?JSON.parse(observedBytes):{};
  writeFileSync(resolve(release,'company-intelligence-refresh.json'),JSON.stringify(safePublicRefresh(good.manifest,{...good.health,...observed},good.inventory))+'\n');
  result={...publicResult,consumerCache:cache.stats,approvalId:good.manifest.productionApproval,cohortStocks:good.manifest.tickers.length,issuers:good.manifest.scope==='PER_ISSUER_ELIGIBILITY'?Object.keys(good.manifest.eligibility).length:45,sourceUsagePolicy:approval.sourceUsagePolicy,checkedAt:new Date().toISOString()};
  writeFileSync(resolve(release,'company-intelligence-delivery.json'),JSON.stringify(result)+'\n');
 }else result=await verifyProductionConsumer(driver,release);
 versionConsumerAssets(release);return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1];
 try{
  if(args[0]==='approve')console.log(JSON.stringify({status:'APPROVED',generation:approve(arg('--directory')).generation}));
  else if(args[0]==='publish')console.log(JSON.stringify(await publishProduction(createS3DriverFromEnv(),arg('--directory'))));
  else if(args[0]==='enable')console.log(JSON.stringify(await setProductionGate(createS3DriverFromEnv(),'AVAILABLE')));
  else if(args[0]==='disable')console.log(JSON.stringify(await setProductionGate(createS3DriverFromEnv(),'DISABLED')));
  else if(args[0]==='stage'){const enabled=approval.deliveryEnabled&&!args.includes('--off');console.log(JSON.stringify(await stageProduction(enabled?createS3DriverFromEnv():null,arg('--release'),{enabled})));}
  else throw Error('INVALID_PRODUCTION_MODE');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
