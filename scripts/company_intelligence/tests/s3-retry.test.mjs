/* Laengeres Wiederholbudget des S3-Treibers, nur wenn VU_S3_MAX_RETRIES gesetzt ist (Steuerung 06.12.2026, Takt 21:17 / Lauf 47570289272). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createS3Driver,createS3DriverFromEnv,extendedRetryFromEnv} from '../../market/storage/s3-driver.mjs';
const BASE={endpoint:'https://acct.r2.example.com',bucket:'b',accessKeyId:'AKIAEXAMPLEKEY1234',secretAccessKey:'secret-value-123456'};
const res=(status,body='')=>new Response(body,{status});
function rig(statuses,extra={}){
 const calls=[],sleeps=[];let i=0;
 const fetchImpl=async(url,init)=>{calls.push({url:String(url),method:init.method});const s=statuses[Math.min(i++,statuses.length-1)];if(s==='net')throw Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNRESET'}});return res(s,s===200?'ok':'<Error><Code>InternalError</Code></Error>');};
 const driver=createS3Driver({...BASE,fetchImpl,sleepImpl:async ms=>{sleeps.push(ms);},...extra});
 return {driver,calls,sleeps};
}
test('RT-1 ohne Erweiterung bleibt alles wie bisher: 5 Versuche, Wartezeiten 1/2/4/8 s, dann Fehler',async()=>{
 const t=rig([500]);await assert.rejects(t.driver.get('k'),/HTTP 500/);
 assert.equal(t.calls.length,5);assert.deepEqual(t.sleeps,[1000,2000,4000,8000]);
 const u=rig([500,500,200]);assert.ok(await u.driver.get('k'));assert.equal(u.calls.length,3);
});
test('RT-2 erweitert: 500 mehrfach, dann 200 laeuft durch (mehr als 5 Versuche)',async()=>{
 const t=rig([500,500,500,500,500,500,200],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000});
 assert.ok(await t.driver.get('k'));assert.equal(t.calls.length,7);
 assert.deepEqual(t.sleeps,[1000,2000,4000,8000,16000,32000]);
});
test('RT-3 erweitert: 500 ueber das Budget hinaus scheitert sauber (maximal 9 Versuche, Wartezeit 183 s mit Deckel 60 s)',async()=>{
 const t=rig([500],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000});
 await assert.rejects(t.driver.get('k'),/HTTP 500/);
 assert.equal(t.calls.length,9);assert.deepEqual(t.sleeps,[1000,2000,4000,8000,16000,32000,60000,60000]);
 assert.equal(t.sleeps.reduce((a,b)=>a+b,0),183000);
});
test('RT-4 4xx ausser 429 wird nie wiederholt; 429 und Netzfehler schon; PUT wird erweitert',async()=>{
 for(const code of [400,403,412]){const t=rig([code],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000});await assert.rejects(t.driver.get('k'),new RegExp('HTTP '+code));assert.equal(t.calls.length,1,String(code));}
 const a=rig([429,'net',503,500,500,500,200],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000});assert.ok(await a.driver.get('k'));assert.equal(a.calls.length,7);
 const p=rig([503,503,503,503,503,200],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000});await p.driver.put('k',Buffer.from('x'));assert.equal(p.calls.length,6);assert.equal(p.calls[0].method,'PUT');
});
test('RT-5 DELETE wird nicht verlaengert (bleibt bei 5 Versuchen)',async()=>{
 const t=rig([500],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:600000,allowDeleteUnderPrefix:'verify/'});
 if(typeof t.driver.delete==='function'){await assert.rejects(t.driver.delete('verify/x'));assert.ok(t.calls.length<=5,String(t.calls.length));}
});
test('RT-6 Zusatzbudget je Treiber: nach Verbrauch gilt wieder die normale Zahl',async()=>{
 const t=rig([500],{extendedMaxRetries:8,retryCapMs:60000,extraRetryBudgetMs:20000});
 await assert.rejects(t.driver.get('a'),/HTTP 500/);const first=t.calls.length;
 assert.ok(first>5&&first<9,'Budget 20 s begrenzt die Erweiterung: '+first);
 t.calls.length=0;await assert.rejects(t.driver.get('b'),/HTTP 500/);assert.equal(t.calls.length,5,'Budget verbraucht: nur noch normale Versuche');
});
test('RT-7 Umgebung: ohne VU_S3_MAX_RETRIES keine Erweiterung; Werte werden begrenzt',()=>{
 assert.deepEqual(extendedRetryFromEnv({}),{});assert.deepEqual(extendedRetryFromEnv({VU_S3_MAX_RETRIES:'4'}),{});assert.deepEqual(extendedRetryFromEnv({VU_S3_MAX_RETRIES:'x'}),{});
 assert.deepEqual(extendedRetryFromEnv({VU_S3_MAX_RETRIES:'8'}),{extendedMaxRetries:8,retryCapMs:16000,extraRetryBudgetMs:600000});
 assert.deepEqual(extendedRetryFromEnv({VU_S3_MAX_RETRIES:'99',VU_S3_RETRY_CAP_MS:'999999',VU_S3_EXTRA_RETRY_BUDGET_MS:'99999999'}),{extendedMaxRetries:12,retryCapMs:120000,extraRetryBudgetMs:1800000});
 assert.deepEqual(extendedRetryFromEnv({VU_S3_MAX_RETRIES:'8',VU_S3_RETRY_CAP_MS:'5',VU_S3_EXTRA_RETRY_BUDGET_MS:'-5'}),{extendedMaxRetries:8,retryCapMs:1000,extraRetryBudgetMs:0});
 const d=createS3DriverFromEnv({VU_HISTORY_S3_ENDPOINT:BASE.endpoint,VU_HISTORY_S3_BUCKET:'b',VU_HISTORY_S3_ACCESS_KEY_ID:'AKIAEXAMPLEKEY1234',VU_HISTORY_S3_SECRET_ACCESS_KEY:'secret-value-123456'});assert.equal(typeof d.get,'function');
});
test('RT-8 der Refresh-Workflow setzt das Budget fuer den Laufschritt; die Zeitreserve des Jobs bleibt',async()=>{
 const {readFileSync}=await import('node:fs'),{fileURLToPath}=await import('node:url'),{dirname,join}=await import('node:path');
 const wf=readFileSync(join(dirname(fileURLToPath(import.meta.url)),'../../../.github/workflows/company-intelligence-refresh.yml'),'utf8');
 assert.match(wf,/VU_S3_MAX_RETRIES: '8'/);assert.match(wf,/VU_S3_RETRY_CAP_MS: '60000'/);assert.match(wf,/VU_S3_EXTRA_RETRY_BUDGET_MS: '600000'/);
 assert.match(wf,/timeout-minutes: 130/);   // Reserve: gemessene Laufzeit 65-80 min + hoechstens ca. 12 min Zusatzbudget
});
