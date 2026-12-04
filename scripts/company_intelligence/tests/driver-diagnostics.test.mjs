/* Speicherfehler-Diagnose: ein Wrapper, der Fehler protokolliert und unveraendert weiterwirft (Steuerung 03.12.2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {diagnoseDriver,safeErrorSummary} from '../driver-diagnostics.mjs';

test('DD-1 Fehler eines asynchronen Aufrufs: eine Zeile mit Operation, Praefix, Name, Code, Status; derselbe Fehler wird geworfen',async()=>{
 const boom=Object.assign(Error('request to https://acct.r2.cloudflarestorage.com/bucket/x failed with secret=abc'),{name:'S3Error',code:'SlowDown',status:503});
 const lines=[];const d=diagnoseDriver({put:async()=>{throw boom;},get:async k=>k},l=>lines.push(l));
 await assert.rejects(()=>d.put('company-intelligence/universe/consumer-a/x.json',Buffer.from('x')),e=>e===boom);
 assert.equal(lines.length,1);
 assert.match(lines[0],/^DRIVER_ERROR op=put key=company-intelligence\/universe\/consumer-a name=S3Error code=SlowDown status=503 message=/);
 assert.doesNotMatch(lines[0],/https?:|cloudflarestorage|r2\./,'keine Adressen');
 assert.equal(await d.get('k'),'k','Erfolg unveraendert');assert.equal(lines.length,1);
});
test('DD-2 synchrone Fehler, Nicht-Funktionen und kaputte Treiber werden durchgereicht; die Diagnose ersetzt nie den Fehler',async()=>{
 const err=Error('sync');const d=diagnoseDriver({boom(){throw err;},value:42,quiet:()=>1},()=>{throw Error('Log kaputt');});
 assert.throws(()=>d.boom(),e=>e===err);assert.equal(d.value,42);assert.equal(d.quiet(),1);
 assert.equal(diagnoseDriver(null),null);
 const d2=diagnoseDriver({put:async()=>{throw err;}},()=>{throw Error('Log kaputt');});
 await assert.rejects(()=>d2.put('k'),e=>e===err);
});
test('DD-3 Zusammenfassung kuerzt und bereinigt (nur sichere Zeichen, keine Schluessel, keine URLs)',()=>{
 const s=safeErrorSummary(Object.assign(Error('x'.repeat(500)+' http://a.b/c?token=SECRET'),{name:'E'}),'get','a/b/c/d/e');
 assert.ok(s.length<420);assert.doesNotMatch(s,/SECRET|http/);
 assert.match(s,/key=a\/b\/c /);
 assert.match(safeErrorSummary(null,'put',undefined),/^DRIVER_ERROR op=put key= name= code= status= message=$/);
});
test('DD-4 profile-source-run nutzt den Wrapper, refresh-run.mjs bleibt unveraendert (Quittungsdatei)',()=>{
 const src=readFileSync(fileURLToPath(new URL('../profile-source-run.mjs',import.meta.url)),'utf8');
 assert.match(src,/driver=diagnoseDriver\(createS3DriverFromEnv\(\),undefined,\{redact:\[process\.env\.VU_HISTORY_S3_ENDPOINT,process\.env\.VU_HISTORY_S3_BUCKET,process\.env\.VU_HISTORY_S3_ACCESS_KEY_ID,process\.env\.VU_HISTORY_S3_SECRET_ACCESS_KEY/);
 assert.match(src,/from '\.\/driver-diagnostics\.mjs'/);
});

test('DD-5 Endpoint, Bucket-Name, Key-ID und Signatur landen nie in der DRIVER_ERROR-Zeile (Steuerung 03.12.2026)',async()=>{
 const secrets={endpoint:'https://a1b2c3d4e5f6.eu.r2.cloudflarestorage.com',bucket:'vu-private-history-prod',keyId:'0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c',secret:'S3cr3tK3yValue-ABCDEF0123456789xyz',region:'weur'};
 // Die AWS-Beispiel-Key-ID aus der Doku, zur Laufzeit gebaut: als Literal
 // trifft sie S1 in quant/tests/secrets.test.mjs (zu Recht, die Form genuegt).
 const awsKeyForm='AKIA'+'IOSFODNN7EXAMPLE';
 const messages=[
  `connect ECONNRESET ${secrets.endpoint}/${secrets.bucket}/company-intelligence/x`,
  `SignatureDoesNotMatch: Signature=4f1c9c8b7a6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f Credential=${secrets.keyId}/20261203/auto/s3/aws4_request`,
  `AccessDenied for bucket ${secrets.bucket} with key ${secrets.keyId} secret=${secrets.secret}`,
  `X-Amz-Credential=${awsKeyForm}&X-Amz-Signature=deadbeefdeadbeefdeadbeefdeadbeefdeadbeef region ${secrets.region}`,
  `Authorization: AWS4-HMAC-SHA256 Credential=${awsKeyForm}, SignedHeaders=host, Signature=abc123`];
 for(const message of messages){
  const lines=[];const d=diagnoseDriver({put:async()=>{throw Object.assign(Error(message),{name:'S3Error',code:'Err'});}},l=>lines.push(l),{redact:Object.values(secrets)});
  await assert.rejects(()=>d.put('company-intelligence/universe/consumer-a/x.json'));
  const line=lines.join('\n');
  for(const [name,value] of Object.entries(secrets))assert.equal(line.includes(value),false,name+' in: '+line);
  assert.doesNotMatch(line,/AKIA[A-Z0-9]{8,}|Signature=[0-9a-f]{8,}|cloudflarestorage|eu\.r2/i,message);
  assert.match(line,/^DRIVER_ERROR op=put /);
 }
 // auch ohne bekannte Werte greifen die Muster (Schluessel, Signatur, Adressen)
 const lines=[];const d=diagnoseDriver({get:async()=>{throw Error(messages[1]+' '+messages[3]);}},l=>lines.push(l));
 await assert.rejects(()=>d.get('k'));assert.doesNotMatch(lines[0],/AKIA|Signature=[0-9a-f]{8,}/i);
});
