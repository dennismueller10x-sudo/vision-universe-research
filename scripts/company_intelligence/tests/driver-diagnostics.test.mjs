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
 assert.match(src,/driver=diagnoseDriver\(createS3DriverFromEnv\(\)\)/);
 assert.match(src,/from '\.\/driver-diagnostics\.mjs'/);
});
