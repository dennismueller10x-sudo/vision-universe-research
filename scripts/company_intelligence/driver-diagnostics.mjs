/* Diagnose fuer Speicherfehler (Steuerung 03.12.2026): profile-source scheiterte am 03.12. um 16:47 mit failureStage CONSUMER_UPLOAD, failureCode REFRESH_STAGE_FAILED.
   refresh-run.mjs (Quittungsdatei, unveraendert) uebernimmt nur Fehlermeldungen aus Grossbuchstaben als failureCode; jede andere Meldung (z. B. ein S3-Fehler) wird zu
   REFRESH_STAGE_FAILED, die Ursache geht verloren. Dieser Wrapper um den Speichertreiber schreibt bei einem Fehler EINE Zeile ins Job-Log (stderr) und wirft denselben Fehler
   unveraendert weiter: Operation, Schluessel-Praefix, Fehlername, Code, HTTP-Status, gekuerzte Meldung ohne Adressen. Keine Zugangsdaten, keine Inhalte, kein Verhalten geaendert. */
const clean=(v,n)=>String(v??'').replace(/https?:\/\/\S+/gi,'<url>').replace(/\b[a-z0-9.-]+\.(?:com|net|org|io|cloud|dev|app)\b/gi,'<host>').replace(/[^\w .:,;<>=\/\-]/g,'?').replace(/\s+/g,' ').trim().slice(0,n);
export function safeErrorSummary(error,op='',key=''){
 const e=error||{};
 return 'DRIVER_ERROR op='+clean(op,20)+' key='+clean(String(key).split('/').slice(0,3).join('/'),60)+' name='+clean(e.name,40)+' code='+clean(e.code,40)+' status='+clean(e.status??e.statusCode??e.$metadata?.httpStatusCode,8)+' message='+clean(e.message,160);
}
export function diagnoseDriver(driver,log=line=>console.error(line)){
 if(!driver||typeof driver!=='object')return driver;
 return new Proxy(driver,{get(target,prop,receiver){
  const value=Reflect.get(target,prop,receiver);
  if(typeof value!=='function'||typeof prop!=='string')return value;
  return function(...args){
   const fail=error=>{try{log(safeErrorSummary(error,prop,typeof args[0]==='string'?args[0]:''));}catch{/* Diagnose darf nie den Fehler ersetzen */}throw error;};
   let result;
   try{result=value.apply(target,args);}catch(error){return fail(error);}
   return result&&typeof result.then==='function'?result.then(v=>v,fail):result;
  };
 }});
}
