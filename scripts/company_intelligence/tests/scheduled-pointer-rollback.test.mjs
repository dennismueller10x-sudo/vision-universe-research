/* Zeiger-Rollback fuer Wecker-Laeufe: nur der Zeiger, nie die Aktivierung (ROLLBACK_46), nur die eigene Generation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {scheduledPointerRollback} from '../scheduled-pointer-rollback.mjs';

const G='a'.repeat(24),PREV='b'.repeat(24);
const mk=(good,result={status:'ROLLED_BACK'})=>{
 const calls={rollback:[],put:[]};
 return {calls,driver:{put:async k=>calls.put.push(k)},deps:{activeNamespace:async()=>'ns',goodState:async()=>good,rollbackGood:async(d,ns,o)=>{calls.rollback.push([ns,o]);return result;}}};
};
const run=async(f,expectGeneration=G)=>{const lines=[];const r=await scheduledPointerRollback({driver:f.driver,expectGeneration,deps:f.deps,log:l=>lines.push(l)});return {...r,lines};};

test('eigene Generation mit Vorgaenger: Zeiger zurueck, nur rollbackGood, keine Aktivierung geschrieben',async()=>{
 const f=mk({generation:G,previous:{generation:PREV}});const r=await run(f);
 assert.deepEqual([r.status,r.exitCode],['ROLLED_BACK',0]);
 assert.deepEqual(f.calls.rollback,[['ns',{expectGeneration:G}]]);assert.deepEqual(f.calls.put,[],'der Treiber wird nicht beschrieben (keine activation.json)');
 assert(r.lines.some(l=>l.startsWith('::warning::')));
});
test('fremde oder fehlende Generation: nichts zu tun, kein Schreiben',async()=>{
 for(const good of [{generation:'c'.repeat(24),previous:{generation:G}},null]){
  const f=mk(good);const r=await run(f);assert.equal(r.exitCode,0);assert.deepEqual(f.calls.rollback,[]);
 }
});
test('ohne vorherige verifizierte Generation: nicht zuruecksetzen (kein LEGACY_FALLBACK), Exit 1 und sichtbarer Fehler',async()=>{
 const f=mk({generation:G,previous:null});const r=await run(f);
 assert.deepEqual([r.status,r.exitCode],['NO_PREVIOUS_VERIFIED_GENERATION',1]);assert.deepEqual(f.calls.rollback,[]);assert(r.lines.some(l=>l.startsWith('::error::')));
});
test('GENERATION_MISMATCH aus rollbackGood und ungueltige Erwartung enden mit Exit 1',async()=>{
 const f=mk({generation:G,previous:{generation:PREV}},{status:'GENERATION_MISMATCH'});assert.equal((await run(f)).exitCode,1);
 assert.equal((await run(mk({generation:G,previous:{}}),'xyz')).status,'EXPECTED_GENERATION_INVALID');
 assert.equal((await run(mk({generation:G,previous:{}},{status:'ALREADY_ROLLED_BACK'}))).exitCode,0);
});
test('Quelltext: keine Aktivierung, kein ROLLBACK_46, nur lesende Importe der Quittungsdatei',()=>{
 const code=readFileSync(fileURLToPath(new URL('../scheduled-pointer-rollback.mjs',import.meta.url)),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 assert.doesNotMatch(code,/activationKey|ROLLBACK_46|refresh-run|production-release|driver\.put/);
 assert.match(code,/import\('\.\/refresh-storage\.mjs'\)/);
});
