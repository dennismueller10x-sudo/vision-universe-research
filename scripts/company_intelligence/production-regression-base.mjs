/* Select only verifiable GitHub event ancestry; never waive protected changes. */
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {masterDetailIntegrationOnly} from './master-detail-integration.mjs';
export const protectedPaths=['quant','discover','supertrader','screener','providers','scripts/market','scripts/quant'];
const sha=value=>/^[a-f0-9]{40}$/.test(value||'');
const git=(args,cwd)=>spawnSync('git',args,{cwd,encoding:'utf8',maxBuffer:4*1024*1024});
export function productionBaseline({eventName,eventPath,pinnedSha,cwd=process.cwd()}){
 const event=['pull_request','push'].includes(eventName)&&eventPath?JSON.parse(readFileSync(eventPath,'utf8')):null;
 let baseline=pinnedSha,baselineBasis='PINNED_PREPARATION_PRODUCTION_BASE';
 if(eventName==='pull_request'&&event){
  const eventBase=event.pull_request?.base?.sha,eventHead=event.pull_request?.head?.sha;
  const ancestry=git(['show','-s','--format=%P','HEAD'],cwd),parents=ancestry.stdout.trim().split(/\s+/);
  if(ancestry.status||parents.length!==2||parents[1]!==eventHead||!parents.every(sha)||!sha(eventBase)||git(['merge-base','--is-ancestor',eventBase,parents[0]],cwd).status)throw Error('TRUSTED_PR_CHECKED_OUT_MERGE_ANCESTRY_REQUIRED');
  baseline=parents[0];baselineBasis='TRUSTED_GITHUB_PR_CHECKOUT_FIRST_PARENT';
 }else if(eventName==='push'&&event){
  const head=git(['rev-parse','HEAD'],cwd);
  if(event.ref!=='refs/heads/main'||!sha(event.before)||!sha(event.after)||head.status||head.stdout.trim()!==event.after||git(['merge-base','--is-ancestor',event.before,event.after],cwd).status)throw Error('TRUSTED_MAIN_PUSH_ANCESTRY_REQUIRED');
  baseline=event.before;baselineBasis='TRUSTED_GITHUB_MAIN_PUSH_PREVIOUS_HEAD';
 }
 if(!sha(baseline))throw Error('EXACT_PRODUCTION_BASE_SHA_REQUIRED');
 return {baseline,baselineBasis,eventBaseSha:event?.pull_request?.base?.sha||event?.before||null};
}
/* Vertragstests statt Pfad-Gates (Plan Neustart §3; core/registry/product-contracts.json#replacesGate; Owner 30.11.2026):
   Eine Aenderung an geschuetzten Eingaben ist fuer sich kein Fehler. Seit #2498 startet der Lauf auch bei Aenderungen an
   discover/*, index.html oder quant/app/page-stock.js - dort ist jede Aenderung zugleich eine geschuetzte Eingabe, der Lauf
   konnte fuer solche PRs also nie gruen werden. Unveraendert streng bleibt, was die Regel schuetzen soll: ein roter Test darf
   nur dann als vorbestehend eingestuft werden, wenn die geschuetzten Eingaben identisch sind (classify-production-regressions.mjs
   prueft das mit `changed`), und im Freigabemodus (validate/publish) ist jede Abweichung weiter ein Fehler. */
export function protectedInputState(baseline,{releaseMode=false,cwd=process.cwd()}={}){
 try{return {changed:false,diff:identicalProtectedInputs(baseline,cwd)};}
 catch(error){
  if(releaseMode||error.message!=='PRE_EXISTING_CLASSIFICATION_REQUIRES_IDENTICAL_PROTECTED_INPUTS')throw error;
  return {changed:true,diff:null};
 }
}
export function identicalProtectedInputs(baseline,cwd=process.cwd()){
 if(!sha(baseline))throw Error('EXACT_PRODUCTION_BASE_SHA_REQUIRED');
 const diff=git(['diff','--name-only',baseline,'HEAD','--',...protectedPaths],cwd);
 if(diff.status)throw Error('PRE_EXISTING_CLASSIFICATION_REQUIRES_IDENTICAL_PROTECTED_INPUTS');
 const changed=diff.stdout.trim().split('\n').filter(Boolean);
 for(const path of changed){
  if(path==='discover/ui/detail.js'){
   const before=git(['show',baseline+':'+path],cwd),after=git(['show','HEAD:'+path],cwd);
   if(!before.status&&!after.status&&masterDetailIntegrationOnly(before.stdout,after.stdout))continue;
  }
  if(path==='discover/tests/company-intelligence-master-detail.test.mjs'&&git(['cat-file','-e',baseline+':'+path],cwd).status&&git(['cat-file','-e','HEAD:'+path],cwd).status===0)continue;
  throw Error('PRE_EXISTING_CLASSIFICATION_REQUIRES_IDENTICAL_PROTECTED_INPUTS');
 }
 return changed;
}
