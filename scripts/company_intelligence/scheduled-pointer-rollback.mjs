/* Zeiger-Rollback fuer Wecker-Laeufe (Steuerung 30.11.2026): setzt den GOOD-Zeiger der EIGENEN, unverifizierten Generation auf die
 * vorherige verifizierte zurueck und aendert die Aktivierung NICHT. Unterschied zu `refresh-run.mjs rollback`: Dort schreibt der
 * Universe-Namespace zusaetzlich ROLLBACK_46 (Legacy-46 wird ausgeliefert, die Profile des Universums fallen weg). Das ist fuer einen
 * seltenen Abbruch nach commitGood zu hart; hier bleiben Universum, Gate und Aktivierung stehen.
 *
 * Nur lesende Importe der Quittungsdatei refresh-storage.mjs (activeNamespace, goodState, rollbackGood); keine Aenderung dort.
 * Ohne vorherige verifizierte Generation (good.previous fehlt) wird NICHT zurueckgesetzt (rollbackGood wuerde sonst LEGACY_FALLBACK
 * schreiben = Legacy-46): Exit 1 mit ::error::, damit die Lage sichtbar ist und ein Mensch entscheidet.
 * Aufruf: node scheduled-pointer-rollback.mjs --expect-generation <24 hex> */
import {pathToFileURL} from 'node:url';

export async function scheduledPointerRollback({driver,expectGeneration,deps,log=console.log}){
 if(!/^[0-9a-f]{24}$/.test(String(expectGeneration||'')))return {status:'EXPECTED_GENERATION_INVALID',exitCode:1};
 const {activeNamespace,goodState,rollbackGood}=deps;
 const ns=await activeNamespace(driver),good=await goodState(driver,ns).catch(()=>null);
 if(!good||good.generation!==expectGeneration){
  // Fremde oder fehlende Generation: nichts ist zurueckzunehmen (ein vorheriger Lauf hat schon zurueckgesetzt, oder ein anderer Lauf ist weiter).
  log(`::notice::Pointer does not carry the own generation; nothing to roll back (${good?'FOREIGN_GENERATION':'NO_GOOD_POINTER'}).`);
  return {status:good?'POINTER_NOT_OURS':'NO_GOOD_POINTER',exitCode:0};
 }
 if(!good.previous){log('::error::Own unverified GOOD pointer has no previous verified generation; pointer left unchanged (needs a decision).');return {status:'NO_PREVIOUS_VERIFIED_GENERATION',exitCode:1};}
 const result=await rollbackGood(driver,ns,{expectGeneration});
 const ok=['ROLLED_BACK','ALREADY_ROLLED_BACK'].includes(result.status);
 log(`${ok?'::warning::':'::error::'}Scheduled run: own unverified GOOD pointer ${result.status}; activation and gate untouched.`);
 return {status:result.status,exitCode:ok?0:1};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const i=process.argv.indexOf('--expect-generation'),expectGeneration=i<0?undefined:process.argv[i+1];
 const {createS3DriverFromEnv}=await import('../market/storage/s3-driver.mjs');
 const {activeNamespace,goodState,rollbackGood}=await import('./refresh-storage.mjs');
 try{const r=await scheduledPointerRollback({driver:createS3DriverFromEnv(),expectGeneration,deps:{activeNamespace,goodState,rollbackGood}});process.exitCode=r.exitCode;}
 catch(error){console.log('::error::scheduled pointer rollback failed: '+String(error?.message||error).slice(0,160).replace(/[^\w :.,-]/g,'?'));process.exitCode=1;}
}
