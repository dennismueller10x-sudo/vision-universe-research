/* Diagnose fuer Speicherfehler (Steuerung 03.12.2026): profile-source scheiterte am 03.12. um 16:47 mit failureStage CONSUMER_UPLOAD, failureCode REFRESH_STAGE_FAILED.
   refresh-run.mjs (Quittungsdatei, unveraendert) uebernimmt nur Fehlermeldungen aus Grossbuchstaben als failureCode; jede andere Meldung (z. B. ein S3-Fehler) wird zu
   REFRESH_STAGE_FAILED, die Ursache geht verloren. Dieser Wrapper um den Speichertreiber schreibt bei einem Fehler EINE Zeile ins Job-Log (stderr) und wirft denselben Fehler
   unveraendert weiter: Operation, Schluessel-Praefix, Fehlername, Code, HTTP-Status, gekuerzte Meldung ohne Adressen. Keine Zugangsdaten, keine Inhalte, kein Verhalten geaendert. */
const SECRET_PATTERNS=[/\b(?:signature|credential|authorization|x-amz-[a-z0-9-]+|access[-_ ]?key[-_ ]?id|secret[-_ ]?access[-_ ]?key|token)\b\s*[=:]\s*\S+/gi,/\b(?:AKIA|ASIA)[A-Z0-9]{12,}\b/g,/\b[a-f0-9]{32,}\b/gi];
/* redact: die tatsaechlichen Werte von Endpoint, Bucket-Name, Key-ID und Secret (aus der Umgebung); sie werden woertlich ersetzt, bevor die Muster greifen. */
export function makeClean(redact=[]){
 const literals=[...new Set((redact||[]).map(v=>String(v??'').trim()).filter(v=>v.length>=4))].sort((a,b)=>b.length-a.length);
 return (v,n)=>{
  let t=String(v??'');
  for(const lit of literals)t=t.split(lit).join('<redacted>');
  for(const re of SECRET_PATTERNS)t=t.replace(re,'<redacted>');
  return t.replace(/https?:\/\/\S+/gi,'<url>').replace(/\b[a-z0-9.-]+\.(?:com|net|org|io|cloud|dev|app)\b/gi,'<host>').replace(/[^\w .:,;<>=\/\-]/g,'?').replace(/\s+/g,' ').trim().slice(0,n);
 };
}
export function safeErrorSummary(error,op='',key='',redact=[]){
 const e=error||{},clean=makeClean(redact);
 return 'DRIVER_ERROR op='+clean(op,20)+' key='+clean(String(key).split('/').slice(0,3).join('/'),60)+' name='+clean(e.name,40)+' code='+clean(e.code,40)+' status='+clean(e.status??e.statusCode??e.$metadata?.httpStatusCode,8)+' message='+clean(e.message,160);
}
export function diagnoseDriver(driver,log=line=>console.error(line),{redact=[]}={}){
 if(!driver||typeof driver!=='object')return driver;
 return new Proxy(driver,{get(target,prop,receiver){
  const value=Reflect.get(target,prop,receiver);
  if(typeof value!=='function'||typeof prop!=='string')return value;
  return function(...args){
   const fail=error=>{try{log(safeErrorSummary(error,prop,typeof args[0]==='string'?args[0]:'',redact));}catch{/* Diagnose darf nie den Fehler ersetzen */}throw error;};
   let result;
   try{result=value.apply(target,args);}catch(error){return fail(error);}
   return result&&typeof result.then==='function'?result.then(v=>v,fail):result;
  };
 }});
}
